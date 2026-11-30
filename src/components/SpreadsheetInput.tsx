import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Workbook, type WorkbookInstance } from '@fortune-sheet/react';
import '@fortune-sheet/react/dist/index.css';
import { createRowId } from '../lib/firestoreService';
import { INPUT1_COLUMNS, INPUT2_COLUMNS, type Input1Row, type Input2Row } from '../types';

type Kind = 'input_1' | 'input_2';
type Row = Input1Row | Input2Row;
const StableWorkbook = memo(Workbook);

function parseAmountValue(raw: unknown): number | null {
  if (typeof raw === 'number') return Number.isFinite(raw) ? raw : null;
  let value = String(raw ?? '').replace(/\u200B/g, '').trim();
  if (!value) return null;
  const negative = /^\\s*\\(.*\\)\\s*$/.test(value) || /^\\s*-/.test(value);
  value = value.replace(/[^0-9.,]/g, '');
  if (!value) return null;
  const comma = value.lastIndexOf(',');
  const dot = value.lastIndexOf('.');
  if (comma >= 0 && dot >= 0) {
    if (comma > dot) value = value.replace(/\\./g, '').replace(',', '.');
    else value = value.replace(/,/g, '');
  } else if (comma >= 0) {
    const groups = value.split(',');
    value = groups.length > 2 || groups[groups.length - 1].length === 3
      ? value.replace(/,/g, '')
      : value.replace(',', '.');
  } else if (dot >= 0) {
    const groups = value.split('.');
    value = groups.length > 2 || groups[groups.length - 1].length === 3
      ? value.replace(/\\./g, '')
      : value;
  }
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) return null;
  return negative ? -Math.abs(parsed) : parsed;
}

function readSheetCell(cell: any): unknown {
  if (cell == null) return undefined;
  if (typeof cell !== 'object') return cell;
  if (cell.v !== undefined && cell.v !== null) {
    if (typeof cell.v === 'object') return cell.v.v ?? cell.v.m ?? cell.m ?? '';
    return cell.v;
  }
  return cell.m ?? '';
}

export function SpreadsheetInput({ kind, rows, input2Rows=[], onRowsChange, onActiveRowChange }: {
  kind: Kind;
  rows: Row[];
  input2Rows?: Input2Row[];
  onRowsChange: (rows: Row[]) => void;
  onActiveRowChange?: (id: string, insertValue?: (value:string)=>void, isKeyCell?: boolean) => void;
}) {
  const isOne = kind === 'input_1';
  const columns = isOne ? INPUT1_COLUMNS : INPUT2_COLUMNS;
  // All field labels are on worksheet row 1. Data starts on worksheet row 2.
  const dataStart = 1;
  const skipNextSheetSync = useRef(false);
  const mounted = useRef(false);
  const workbookRef = useRef<WorkbookInstance|null>(null);
  const lastLocalSignature = useRef<string|null>(null);
  // Bind visible worksheet rows to stable Firestore document IDs, not array indexes.
  const worksheetRowToRowId = useRef<Map<number,string>>(new Map());
  const [renderRows,setRenderRows] = useState<Row[]>(rows);
  // Keep an immediately updated draft ref. React props can lag behind a burst
  // of spreadsheet callbacks (especially multi-row paste), so callbacks must
  // never rebuild their next state from the last rendered props.
  const liveRowsRef = useRef<Row[]>(rows);
  const latestSelection = useRef({isOne,columns,dataStart,rows,onActiveRowChange,onRowsChange});
  latestSelection.current={isOne,columns,dataStart,rows:liveRowsRef.current,onActiveRowChange,onRowsChange};

  useEffect(()=>{
    const signature=JSON.stringify(rows);
    const isLocalEcho=lastLocalSignature.current===signature;
    liveRowsRef.current=rows;
    worksheetRowToRowId.current.clear();
    rows.forEach((row,index)=>worksheetRowToRowId.current.set(dataStart+index,row.id));
    setRenderRows(rows);
    if(isLocalEcho){
      lastLocalSignature.current=null;
      skipNextSheetSync.current=true;
    }
  },[rows,dataStart]);

  const sheetData = useMemo(() => {
    const cells: any[] = [];
    const put = (r:number, c:number, value:any, style:Record<string,any>={}) => cells.push({r,c,v:{v:value,m:String(value??''),...style}});
    const headerStyle = (bg:string, font='Tahoma', size=9) => ({
      bg, fc:'#111111', bl:1, fs:size, ff:font, ht:0, vt:0, tb:2,
    });
    const widths = isOne
      ? [33,348,112,102,348,112,102,348,112,102,73]
      : [109,326,165,96,361,95,137,96];

    if (isOne) {
      const fills:Record<string,string> = {
        no:'#BFBFBF',
        nomor_spp:'#FFFF00', tanggal_spp:'#FFFF00', nilai_spp:'#FFFF00',
        nomor_spm:'#E739DF', tanggal_spm:'#92D050', nilai_spm:'#92D050',
        nomor_sp2d:'#00B0F0', tanggal_sp2d:'#00B0F0', nilai_sp2d:'#00B0F0',
        bulan:'#00B0F0',
      };
      columns.forEach((column,index) => put(0,index,column.label,headerStyle(fills[String(column.key)]||'#FFFFFF')));
    } else {
      columns.forEach((column,index) => {
        const key=String(column.key);
        const label=key==='nilai_bruto'?'Nilai (Rp) Bruto':column.label;
        const fill=key==='nomor_spm'?'#E739DF':'#FCE4D6';
        put(0,index,label,headerStyle(fill,'Calibri',10));
      });
    }

    const currencyKeys=new Set(['nilai_spp','nilai_spm','nilai_sp2d','nilai_bruto']);
    const dataCells = renderRows.flatMap((row,index) => columns.map((column,c) => {
      const key=String(column.key);
      const raw=(row as any)[key];
      const isCurrency=currencyKeys.has(key);
      const numeric = isCurrency ? parseAmountValue(raw) : null;
      const value = raw == null ? '' : String(raw).replace(/\u200B/g, '');
      const safeText = value ? '\u200B' + value : '';
      const display = isCurrency && numeric !== null
        ? new Intl.NumberFormat('id-ID',{maximumFractionDigits:0}).format(numeric)
        : safeText;
      const isPrimaryKey=key==='nomor_spm';
      return {
        r:dataStart+index,c,
        v:{
          v:isCurrency?(numeric ?? ''):safeText,
          m:isCurrency?display:safeText,
          ct:isCurrency?{fa:'#,##0',t:'n'}:{fa:'@',t:'s'},
          ...(isPrimaryKey?{bg:'#FCE7F9',fc:'#581C87'}:{}),
        },
      };
    }));
    cells.push(...dataCells);

    const formattedRows=Math.max(100,renderRows.length+30);
    const textColumns=columns.map((column,index) =>
      currencyKeys.has(String(column.key)) ? -1 : index
    ).filter(index=>index>=0);
    const occupied=new Set(dataCells.map(cell=>String(cell.r)+'|'+String(cell.c)));
    for(let r=dataStart;r<dataStart+formattedRows;r++) {
      for(const c of textColumns) {
        if(!occupied.has(String(r)+'|'+String(c))) {
          cells.push({r,c,v:{v:'',m:'',ct:{fa:'@',t:'s'},...(isOne&&columns[c].key==='nomor_spm'?{bg:'#FCE7F9',fc:'#581C87'}:{})}});
        }
      }
    }

    return [{
      name:isOne?'Input 1':'Input 2',
      index:isOne?'input1':'input2',
      status:1,
      order:0,
      row:dataStart+formattedRows,
      column:columns.length,
      defaultRowHeight:24,
      defaultColWidth:110,
      celldata:cells,
      showGridLines:1,
      config:{
        rowlen:{'0':36},
        columnlen:Object.fromEntries(widths.map((width,index)=>[index,width])),
        borderInfo:[{
          rangeType:'range',
          borderType:'border-all',
          style:1,
          color:'#000000',
          range:[{row:[0,dataStart+formattedRows-1],column:[0,columns.length-1]}],
        }],
      },
    }];
  },[columns,dataStart,isOne,renderRows]);

  // FortuneSheet treats its initial `data` prop as initialization only.
  // When Firestore sends a fresh server snapshot, synchronize the workbook
  // through its public API instead of waiting for a route remount.
  // Local cell edits do not change renderRows, so this won't reset the user's
  // cursor or overwrite an in-progress edit on every keystroke.
  useEffect(() => {
    if (skipNextSheetSync.current) {
      skipNextSheetSync.current=false;
      return;
    }
    if (!mounted.current || !workbookRef.current) return;
    workbookRef.current.updateSheet(sheetData as any);
  }, [sheetData]);

  useEffect(() => {
    mounted.current=true;
    return () => { mounted.current=false; };
  },[]);

  const onSelectionChange = useCallback((_sheetId:string, active:any) => {
    if(!mounted.current)return;
    const current=latestSelection.current;
    if(!current.isOne)return;
    const row=active?.row_focus??active?.row?.[0];
    const col=active?.column_focus??active?.column?.[0];
    const keyColumn=current.columns.findIndex(column=>column.key==='nomor_spm');
    if(typeof row==='number'&&col===keyColumn&&row>=current.dataStart) {
      const mappedId=worksheetRowToRowId.current.get(row);
      let target=mappedId===undefined?undefined:liveRowsRef.current.find(item=>item.id===mappedId);
      // Make an empty Input 1 row when the user selects its primary-key cell,
      // so Insert is available even before using the separate Add row button.
      if(!target) {
        const currentRows=liveRowsRef.current;
        const newRow:Input1Row={id:createRowId(),no:String(currentRows.length+1),nomor_spp:'',tanggal_spp:'',nilai_spp:null,nomor_spm:'',tanggal_spm:'',nilai_spm:null,nomor_sp2d:'',tanggal_sp2d:'',nilai_sp2d:null,bulan:''};
        target=newRow;
        const next=[...currentRows,newRow];
        worksheetRowToRowId.current.set(row,newRow.id);
        liveRowsRef.current=next;
        lastLocalSignature.current=JSON.stringify(next);
        current.onRowsChange(next);
      }
      current.onActiveRowChange?.(target.id,(value:string)=>{
        workbookRef.current?.setCellValue(row,keyColumn,value);
      },true);
    } else {
      current.onActiveRowChange?.('');
    }
  },[]);

  const onChange = useCallback((workbookData:any[]) => {
    if(!mounted.current) return;
    const sheet=workbookData?.[0];
    let source=sheet?.data;
    if(!Array.isArray(source) && Array.isArray(sheet?.celldata)) {
      const maxRow=Math.max(dataStart, ...sheet.celldata.map((cell:any)=>Number(cell?.r??0)));
      const maxCol=Math.max(columns.length-1, ...sheet.celldata.map((cell:any)=>Number(cell?.c??0)));
      const matrix:any[][]=Array.from({length:maxRow+1},()=>Array(maxCol+1).fill(null));
      sheet.celldata.forEach((cell:any)=>{
        if(typeof cell?.r==='number'&&typeof cell?.c==='number') matrix[cell.r][cell.c]=cell.v;
      });
      source=matrix;
    }
    if(!Array.isArray(source)) return;

    const next=[...liveRowsRef.current] as Row[];
    let changed=false;
    const makeEmptyRow=(id:string,no:string):Row=>isOne
      ? {id,no,nomor_spp:'',tanggal_spp:'',nilai_spp:null,nomor_spm:'',tanggal_spm:'',nilai_spm:null,nomor_sp2d:'',tanggal_sp2d:'',nilai_sp2d:null,bulan:''}
      : {id,no,tanggal_spm:'',nomor_spm:'',unit_skpd:'',nama_penerima:'',keterangan:'',jenis_spm:'',nilai_bruto:null,bulan:''};
    const parseAmount=(raw:unknown):number|null=>{
      if(typeof raw==='number')return Number.isFinite(raw)?raw:null;
      let value=String(raw??'').trim().replace(/[^0-9,.-]/g,'');
      if(!value)return null;
      if(value.includes(',')) value=value.replace(/\./g,'').replace(',','.');
      else if((value.match(/\./g)||[]).length>1 || /^-?\d{1,3}\.\d{3}$/.test(value)) value=value.replace(/\./g,'');
      const parsed=Number(value);
      return Number.isFinite(parsed)?parsed:null;
    };

    source.forEach((line:any[],rowIndex:number) => {
      if(rowIndex<dataStart||!Array.isArray(line))return;
      let rowId=worksheetRowToRowId.current.get(rowIndex);
      let draftIndex=rowId?next.findIndex(item=>item.id===rowId):-1;
      let existing=draftIndex>=0?next[draftIndex]:undefined;
      const values=columns.map((column,c)=>{
        const cell=line[c];
        if(cell==null)return (existing as any)?.[String(column.key)]??'';
        const extracted = readSheetCell(cell);
        return typeof extracted === 'string' ? extracted.replace(/\u200B/g, '') : extracted;
      });
      const hasContent=values.some(value=>String(value??'').trim()!=='');
      if(!existing){
        if(!hasContent)return;
        existing=makeEmptyRow(createRowId(),String(next.length+1));
        rowId=existing.id;
        draftIndex=next.length;
        next.push(existing);
        worksheetRowToRowId.current.set(rowIndex,rowId);
      }
      const updated:any={...existing};
      columns.forEach((column,c)=>{
        const key=String(column.key);
        const raw=values[c];
        if(['nilai_spp','nilai_spm','nilai_sp2d','nilai_bruto'].includes(key)) updated[key]=parseAmountValue(raw);
        else updated[key]=String(raw??'');
      });

      if(isOne){
        const spm=String(updated.nomor_spm??'').trim();
        const linked=spm?input2Rows.find(option=>String(option.nomor_spm??'').trim()===spm):undefined;
        if(linked){
          updated.tanggal_spm=linked.tanggal_spm??'';
          updated.nilai_spm=linked.nilai_bruto??null;
          updated.bulan=linked.bulan??updated.bulan??'';
        }
      }
      const keys=columns.map(column=>String(column.key));
      const rowChanged=keys.some(key=>String((existing as any)[key]??'')!==String(updated[key]??''));
      if(rowChanged){
        next[draftIndex]=updated;
        changed=true;
      }
    });
    if(changed) {
      liveRowsRef.current=next;
      lastLocalSignature.current=JSON.stringify(next);
      setRenderRows(next);
      onRowsChange(next);
    }
  },[columns,dataStart,input2Rows,isOne,onRowsChange]);

  const changeHandlerRef=useRef(onChange);
  changeHandlerRef.current=onChange;
  const stableOnChange=useCallback((data:any[])=>changeHandlerRef.current(data),[]);
  const hooks=useMemo(()=>({afterSelectionChange:onSelectionChange}),[onSelectionChange]);

  return <div className="fortune-wrap">
    <StableWorkbook
      key={kind}
      ref={workbookRef}
      data={sheetData as any}
      onChange={stableOnChange}
      hooks={hooks}
      showToolbar
      showFormulaBar
      showSheetTabs={false}
      lang="en"
    />
  </div>;
}

    source.forEach((line:any[],rowIndex:number) => {
      if(rowIndex<dataStart||!Array.isArray(line))return;
      let rowId=worksheetRowToRowId.current.get(rowIndex);
      let draftIndex=rowId?next.findIndex(item=>item.id===rowId):-1;
      let existing=draftIndex>=0?next[draftIndex]:undefined;
      const values=columns.map((column,c)=>{
        const cell=line[c];
        if(cell==null)return (existing as any)?.[String(column.key)]??'';
        const extracted = readSheetCell(cell);
        return typeof extracted === 'string' ? extracted.replace(/\u200B/g, '') : extracted;
      });
      const hasContent=values.some(value=>String(value??'').trim()!=='');
      if(!existing){
        if(!hasContent)return;
        existing=makeEmptyRow(createRowId(),String(next.length+1));
        rowId=existing.id;
        draftIndex=next.length;
        next.push(existing);
        worksheetRowToRowId.current.set(rowIndex,rowId);
      }
      const updated:any={...existing};
      columns.forEach((column,c)=>{
        const key=String(column.key);
        const raw=values[c];
        if(['nilai_spp','nilai_spm','nilai_sp2d','nilai_bruto'].includes(key)) updated[key]=parseAmountValue(raw);
        else updated[key]=String(raw??'');
      });

      if(isOne){
        const spm=String(updated.nomor_spm??'').trim();
        const linked=spm?input2Rows.find(option=>String(option.nomor_spm??'').trim()===spm):undefined;
        if(linked){
          updated.tanggal_spm=linked.tanggal_spm??'';
          updated.nilai_spm=linked.nilai_bruto??null;
          updated.bulan=linked.bulan??updated.bulan??'';
        }
      }
      const keys=columns.map(column=>String(column.key));
      const rowChanged=keys.some(key=>String((existing as any)[key]??'')!==String(updated[key]??''));
      if(rowChanged){
        next[draftIndex]=updated;
        changed=true;
      }
    });
    if(changed) {
      liveRowsRef.current=next;
      lastLocalSignature.current=JSON.stringify(next);
      setRenderRows(next);
      onRowsChange(next);
    }
  },[columns,dataStart,input2Rows,isOne,onRowsChange]);

  const changeHandlerRef=useRef(onChange);
  changeHandlerRef.current=onChange;
  const stableOnChange=useCallback((data:any[])=>changeHandlerRef.current(data),[]);
  const hooks=useMemo(()=>({afterSelectionChange:onSelectionChange}),[onSelectionChange]);

  return <div className="fortune-wrap">
    <StableWorkbook
      key={kind}
      ref={workbookRef}
      data={sheetData as any}
      onChange={stableOnChange}
      hooks={hooks}
      showToolbar
      showFormulaBar
      showSheetTabs={false}
      lang="en"
    />
  </div>;
}
