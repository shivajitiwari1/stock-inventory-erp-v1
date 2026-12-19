'use client';
import { useAuth } from '@/components/AuthContext';
export default function ProfilePage(){
  const { user } = useAuth();
  return <div className="space-y-4"><div><h1 className="text-2xl font-bold text-gray-900 dark:text-slate-100">My Profile</h1><p className="text-sm text-gray-500">Platform administrator profile.</p></div><div className="bg-white dark:bg-slate-800 border rounded-xl p-6 text-sm space-y-2"><div><span className="text-gray-500">Name:</span> <span className="font-medium text-gray-900 dark:text-slate-100">{user?.name}</span></div><div><span className="text-gray-500">Email:</span> <span className="font-medium text-gray-900 dark:text-slate-100">{user?.email}</span></div><div><span className="text-gray-500">Role:</span> <span className="font-medium text-gray-900 dark:text-slate-100">{user?.role}</span></div><div><span className="text-gray-500">Portal:</span> <span className="font-medium text-gray-900 dark:text-slate-100">{user?.portal}</span></div></div></div>;
}
