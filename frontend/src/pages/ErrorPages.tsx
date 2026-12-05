import React from 'react';
import { ShieldAlert, ArrowLeft, Home, Compass } from 'lucide-react';
import { Button } from '../components/common/Button';
import { Link, useNavigate } from 'react-router-dom';

export const Forbidden403Page: React.FC = () => {
  const navigate = useNavigate();
  return (
    <div className="min-h-[75dvh] flex flex-col items-center justify-center text-center p-6 bg-slate-50/50 dark:bg-slate-950">
      <div className="w-16 h-16 rounded-2xl bg-amber-100 dark:bg-amber-950/60 border border-amber-200 dark:border-amber-900 text-amber-700 dark:text-amber-400 flex items-center justify-center mb-4 shadow-xs">
        <ShieldAlert className="w-8 h-8" />
      </div>
      <h1 className="text-2xl sm:text-3xl font-black text-slate-900 dark:text-slate-100 tracking-tight">
        403 — Không có quyền truy cập
      </h1>
      <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 max-w-md mt-2 mb-6 leading-relaxed">
        Tài khoản của bạn chưa được cấp quyền (Permission) hoặc nằm ngoài phạm vi dữ liệu pháp nhân (Data Scope) cho chức năng này.
      </p>
      <div className="flex flex-wrap items-center justify-center gap-2.5">
        <Button variant="outline" size="md" onClick={() => navigate(-1)} icon={<ArrowLeft className="w-4 h-4" />}>
          Quay lại trang trước
        </Button>
        <Link to="/">
          <Button variant="primary" size="md" icon={<Home className="w-4 h-4" />}>
            Về Tổng quan điều hành
          </Button>
        </Link>
      </div>
    </div>
  );
};

export const NotFound404Page: React.FC = () => {
  const navigate = useNavigate();
  return (
    <div className="min-h-[100dvh] flex flex-col items-center justify-center text-center p-6 bg-slate-50 dark:bg-slate-950">
      <div className="w-16 h-16 rounded-2xl bg-blue-50 dark:bg-blue-950/50 border border-blue-200 dark:border-blue-900 text-blue-600 dark:text-sky-400 flex items-center justify-center mb-4 shadow-xs">
        <Compass className="w-8 h-8" />
      </div>
      <span className="text-xs font-mono font-bold uppercase tracking-widest text-blue-600 dark:text-sky-400">Mã lỗi 404</span>
      <h1 className="text-2xl sm:text-3xl font-black text-slate-900 dark:text-slate-100 mt-1 tracking-tight">
        Trang không tồn tại
      </h1>
      <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 max-w-sm mt-2 mb-6 leading-relaxed">
        Đường dẫn bạn yêu cầu không tồn tại hoặc đã được di chuyển sang phân hệ khác.
      </p>
      <div className="flex flex-wrap items-center justify-center gap-2.5">
        <Button variant="outline" size="md" onClick={() => navigate(-1)} icon={<ArrowLeft className="w-4 h-4" />}>
          Quay lại
        </Button>
        <Link to="/">
          <Button variant="primary" size="md" icon={<Home className="w-4 h-4" />}>
            Về Trang chủ
          </Button>
        </Link>
      </div>
    </div>
  );
};
