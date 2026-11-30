import { useEffect, useState } from 'react';
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { onSnapshot, collection } from 'firebase/firestore';
import { AuthProvider, useAuth } from './contexts/AuthContext';
import AppLayout from './components/AppLayout';
import LoginPage from './pages/LoginPage';
import DashboardPage from './pages/DashboardPage';
import SpreadsheetPage from './pages/SpreadsheetPage';
import OutputPage from './pages/OutputPage';
import { db } from './firebase';
import type { Input1Row, Input2Row } from './types';
import { getSessionDraft, getPendingSync, mergePendingSync, getSessionRows, setSessionRows } from './lib/sessionDrafts';
import { sortRowsByNo } from './lib/firestoreService';
import { Toaster, toast } from 'sonner';

function Protected({ children }: { children: JSX.Element }) {
  const { user, loading } = useAuth(); const location = useLocation();
  if (loading) return <div className="loading-screen"><div className="loading-mark"/><span>Memuat workspace...</span></div>;
  return user ? children : <Navigate to="/login" replace state={{ from: location }} />;
}

function AppRoutes() {
  const { user } = useAuth();
  // Keep both Firestore listeners and their data above the routed pages.
  // Navigating Input 1 <-> Input 2 now preserves one live workspace instead
  // of unmounting the page and fetching the whole collection again.
  const [input1, setInput1] = useState<Input1Row[]>(() => sortRowsByNo(getSessionRows<Input1Row>('input_1') ?? []));
  const [input2, setInput2] = useState<Input2Row[]>(() => sortRowsByNo(getSessionRows<Input2Row>('input_2') ?? []));
  const [loading1, setLoading1] = useState(() => !getSessionRows<Input1Row>('input_1'));
  const [loading2, setLoading2] = useState(() => !getSessionRows<Input2Row>('input_2'));

  useEffect(() => {
    if (!user) return;
    const stop1 = onSnapshot(collection(db,'input_1'),{includeMetadataChanges:true},s=>{
      const loaded=s.docs.map(d=>({...d.data(),id:d.id} as Input1Row));
      const merged=sortRowsByNo(mergePendingSync('input_1',loaded,!s.metadata.fromCache));
      setInput1(merged);
      setSessionRows('input_1',merged);
      if(!s.metadata.fromCache)setLoading1(false);
    },e=>{setLoading1(false);toast.error('Gagal memuat Input 1: '+e.message);});
    const stop2 = onSnapshot(collection(db,'input_2'),{includeMetadataChanges:true},s=>{
      const loaded=s.docs.map(d=>({...d.data(),id:d.id} as Input2Row));
      const merged=sortRowsByNo(mergePendingSync('input_2',loaded,!s.metadata.fromCache));
      setInput2(merged);
      setSessionRows('input_2',merged);
      if(!s.metadata.fromCache)setLoading2(false);
    },e=>{setLoading2(false);toast.error('Gagal memuat Input 2: '+e.message);});
    return ()=>{stop1();stop2();};
  },[user?.uid]);

  return <Routes>
    <Route path="/login" element={<LoginPage/>}/>
    <Route path="/" element={<Protected><AppLayout/></Protected>}>
      <Route index element={<DashboardPage input1={input1} input2={input2}/>}/>
      <Route path="input1" element={<SpreadsheetPage key="input_1" kind="input_1" rows={input1} input2Rows={input2} isLoading={loading1}/>}/>
      <Route path="input2" element={<SpreadsheetPage key="input_2" kind="input_2" rows={input2} input2Rows={input2} isLoading={loading2}/>}/>
      <Route path="output" element={<OutputPage input1={input1} input2={input2}/>}/>
    </Route>
    <Route path="*" element={<Navigate to={user ? '/' : '/login'} replace/>}/>
  </Routes>;
}
export default function App() {
  return <BrowserRouter><AuthProvider><AppRoutes/><Toaster position="bottom-right" richColors/></AuthProvider></BrowserRouter>;
}
