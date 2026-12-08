import React from 'react';
import { Compass, FolderPlus, MessagesSquare } from 'lucide-react';
import { startProductTour } from '../../lib/productTour';
import { PrimaryButton, SecondaryButton } from '../ui/dashboard-kit';

/**
 * The dashboard of a workspace without projects: one dashed box in the middle of
 * the page with a single heading. The guided tour starts from here by itself on a
 * first visit and points at the button in this box.
 */
export const EmptyDashboard: React.FC<{ canManage: boolean; onNewProject: () => void; onOpenChat: () => void }> = ({ canManage, onNewProject, onOpenChat }) => (
  <div className="w-full min-h-[calc(100vh-180px)] flex items-center justify-center py-8 text-start">
    <section data-tour="empty-start" aria-labelledby="empty-dashboard-title"
      className="w-full max-w-xl rounded-3xl border-2 border-dashed border-slate-300 dark:border-slate-700 bg-white/60 dark:bg-slate-900/30 px-6 py-10 sm:px-10 sm:py-12 text-center">
      <span aria-hidden="true" className="mx-auto w-14 h-14 rounded-2xl bg-blue-50 dark:bg-blue-500/10 text-blue-600 dark:text-blue-400 border border-blue-100 dark:border-blue-500/20 inline-flex items-center justify-center">
        {canManage ? <FolderPlus size={26} /> : <MessagesSquare size={26} />}
      </span>
      <h1 id="empty-dashboard-title" className="mt-5 text-lg sm:text-xl font-black text-slate-900 dark:text-white">
        {canManage ? 'اولین پروژه را بسازید' : 'هنوز پروژه‌ای به شما سپرده نشده است'}
      </h1>
      <p className="mt-2 text-xs sm:text-sm leading-7 text-slate-500 dark:text-slate-400">
        {canManage
          ? 'داشبورد با اولین پروژه جان می‌گیرد: وظایف، نقشهٔ راه تیم‌ها و نمودارهای پیشرفت همه از همین‌جا شروع می‌شوند. راهنمای مرحله‌ای هم قدم‌به‌قدم همراهتان است.'
          : 'وقتی مدیر، شما را به پروژه‌ای اضافه کند، کارها و پیشرفت آن اینجا نمایش داده می‌شود. تا آن موقع می‌توانید با تیم گفتگو کنید.'}
      </p>
      <div className="mt-6 flex flex-wrap items-center justify-center gap-2">
        {canManage
          ? <PrimaryButton icon={FolderPlus} onClick={onNewProject} data-tour="new-project">ساخت اولین پروژه</PrimaryButton>
          : <PrimaryButton icon={MessagesSquare} onClick={onOpenChat}>گفتگوی تیمی</PrimaryButton>}
        <SecondaryButton icon={Compass} onClick={startProductTour}>راهنمای مرحله‌ای</SecondaryButton>
      </div>
    </section>
  </div>
);
