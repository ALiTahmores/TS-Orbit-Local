import { DeliveryBoards } from './projects/DeliveryBoards';
import React, { useState, useMemo, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { useProject } from '../context/ProjectContext';
import { CustomSelect, CustomSelectOption } from './common/CustomSelect';
import { OverviewTab } from './projects/overview/OverviewTab';
import { ProjectFilesTab } from './projects/ProjectFilesTab';
import { ClientPortalView } from './projects/ClientPortalView';
import { ProjectsManagerView } from './projects/ProjectsManagerView';
import { ProjectSettingsView } from './projects/ProjectSettingsView';
import { TasksAndSchedulingView } from './projects/TasksAndSchedulingView';
import { CreateProjectModal } from './projects/CreateProjectModal';
import { SpecialistsView } from './SpecialistsView';
import { 
  Project, 
  Task, 
  TeamMember,
  TaskStatus,
  TaskPriority
} from '../types';
import { 
  Folder, 
  Calendar, 
  User2, 
  UserCheck,
  Plus, 
  CheckSquare, 
  Clock, 
  AlertCircle, 
  CheckCircle,
  FileText,
  Search,
  LayoutGrid,
  Shield,
  Activity,
  Trash2,
  ExternalLink,
  FolderPlus,
  ShieldAlert,
  Bell,
  Users,
  Filter,
  ArrowUpDown,
  EyeOff,
  Kanban,
  Timer,
  Flag,
  BarChart2,
  ListTodo,
  Sparkles,
  Play,
  Pause,
  ChevronDown,
  ChevronUp,
  ChevronLeft,
  ChevronRight,
  MoreHorizontal,
  Check,
  Building2,
  Globe,
  SlidersHorizontal,
  Columns,
  ListFilter,
  Layers,
  Award,
  Download,
  UploadCloud,
  Copy,
  Link as LinkIcon,
  MessageSquare,
  PieChart,
  ShieldCheck,
  Send,
  FileCode,
  FileSpreadsheet,
  CheckCircle2,
  XCircle,
  HelpCircle,
  Share2,
  TrendingUp,
  DollarSign,
  Radio,
  FileCheck,
  Briefcase,
  Database,
  Code,
  RefreshCw,
  Zap,
  FolderOpen
} from 'lucide-react';

// Persian Digits Helper
const toPersianDigits = (n: string | number): string => {
  if (n === null || n === undefined) return '';
  const farsiDigits = ['۰', '۱', '۲', '۳', '۴', '۵', '۶', '۷', '۸', '۹'];
  return String(n).replace(/[0-9]/g, (x) => farsiDigits[parseInt(x, 10)]);
};

export const ProjectsView: React.FC = () => {
  const { 
    projects, 
    tasks, 
    teamMembers,
    selectedProject, 
    setSelectedProject, 
    updateTaskStatus,
    updateProject, 
    createTask,
    createProject,
    currentUser,
    notifications,
    files,
    clients,
    activeSubTab,
    setActiveSubTab,
    openNewProjectModal,
    t,
    isRtl,
    locale
  } = useProject();

  // Active Main Navigation Item
  type NavigationTab = 'overview' | 'active_projects' | 'files' | 'portal' | 'tasks' | 'content-seo' | 'team' | 'feedback';

  const getInitialNavTab = (subTab: string): NavigationTab => {
    if (subTab === 'content-seo') return 'content-seo';
    if (subTab === 'files') return 'files';
    if (subTab === 'clients' || subTab === 'feedback' || subTab === 'portal') return 'portal';
    if (subTab === 'tasks' || subTab === 'tasks-schedule') return 'tasks';
    if (subTab === 'active_projects') return 'active_projects';
    if (subTab === 'team') return 'team';
    return 'overview';
  };

  const [activeTab, setActiveTab] = useState<NavigationTab>(() => getInitialNavTab(activeSubTab));

  // Synchronize state if activeSubTab changes from global navigation
  useEffect(() => {
    setActiveTab(getInitialNavTab(activeSubTab));
  }, [activeSubTab]);

  useEffect(() => {
    const handleOpenModal = () => openNewProjectModal();
    window.addEventListener('open-create-project-modal', handleOpenModal);
    return () => {
      window.removeEventListener('open-create-project-modal', handleOpenModal);
    };
  }, []);

  const handleTabChange = (tab: NavigationTab) => {
    setActiveTab(tab);
    if(tab==='content-seo') setActiveSubTab?.('content-seo');
    else if (tab === 'files') setActiveSubTab?.('files');
    else if (tab === 'portal' || tab === 'feedback') setActiveSubTab?.('clients');
    else if (tab === 'overview' || tab === 'active_projects') setActiveSubTab?.('overview');
    else if (tab === 'tasks') setActiveSubTab?.('tasks');
    else if (tab === 'team') setActiveSubTab?.('team');
  };

  // Tasks Secondary View Toggle: 'table' | 'gantt' | 'kanban' | 'time'
  const [activeTasksView, setActiveTasksView] = useState<'table' | 'gantt' | 'kanban' | 'time'>('table');

  // Search & Filter Toolbar States
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedMemberFilter, setSelectedMemberFilter] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [sortKey, setSortKey] = useState<'name' | 'progress' | 'deadline'>('name');

  // Accordion Group Collapses in Tasks Table
  const [collapsedGroups, setCollapsedGroups] = useState<Record<string, boolean>>({
    'this_month': false,
    'next_month': false,
    'completed': false
  });

  // Table Row Selection
  const [selectedProjectIds, setSelectedProjectIds] = useState<string[]>([]);

  // Expanded Tasks Drawer per Project ID
  const [expandedTasksProjectId, setExpandedTasksProjectId] = useState<string | null>(null);

  // Status Popover state
  const [statusPopoverProjectId, setStatusPopoverProjectId] = useState<string | null>(null);
  const [statusPopoverCoords, setStatusPopoverCoords] = useState<{ top: number; right: number } | null>(null);

  // Local Project Status Overrides


  // Create Project Modal State
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [newTitle, setNewTitle] = useState('');
  const [newDesc, setNewDesc] = useState('');
  const [newBudget, setNewBudget] = useState('');
  const [newDeadline, setNewDeadline] = useState('');
  const [newClient, setNewClient] = useState('');
  const [newWebsiteUrl, setNewWebsiteUrl] = useState('');

  // Quick Inline Task Creation Title
  const [newTaskTitle, setNewTaskTitle] = useState('');

  // TAB: Content Lifecycle Pipeline State
  const [contentPipeline, setContentPipeline] = useState<any[]>([]);

  // TAB: SEO Checklist State
  const [seoChecklist, setSeoChecklist] = useState<any[]>([]);

  // TAB: File Assets State
  const [localAssets, setLocalAssets] = useState<any[]>([]);

  // TAB: Client Portal States
  const [isClientPortalActive, setIsClientPortalActive] = useState<boolean>(false);
  const [copiedLink, setCopiedLink] = useState<boolean>(false);
  const [clientFeedbacks, setClientFeedbacks] = useState<any[]>([]);

  const toggleGroup = (groupKey: string) => {
    setCollapsedGroups(prev => ({ ...prev, [groupKey]: !prev[groupKey] }));
  };

  const handleSelectAllInGroup = (groupProjects: Project[]) => {
    const groupIds = groupProjects.map(p => p.id);
    const allSelected = groupIds.every(id => selectedProjectIds.includes(id));
    if (allSelected) {
      setSelectedProjectIds(prev => prev.filter(id => !groupIds.includes(id)));
    } else {
      setSelectedProjectIds(prev => Array.from(new Set([...prev, ...groupIds])));
    }
  };

  const toggleProjectSelection = (id: string) => {
    setSelectedProjectIds(prev => 
      prev.includes(id) ? prev.filter(i => i !== id) : [...prev, id]
    );
  };

  const getProjectStatus = (project:Project):string => ({ACTIVE:'inprogress',IN_PROGRESS:'inprogress',DRAFT:'pending',COMPLETED:'completed',CANCELLED:'cancelled',ARCHIVED:'archived'}[project.status] || project.status);
  const setProjectStatus = async(projectId:string,newStatus:string) => {
    await updateProject(projectId,{status:newStatus as any}); setStatusPopoverProjectId(null);
  };
  const getProjectTrackedTime = (project:Project):string => {
    const minutes=Math.round(Number(project.loggedHours || 0)*60);return String(Math.floor(minutes/60)).padStart(2,'0')+':'+String(minutes%60).padStart(2,'0');
  };

  const handleCreateProjectSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTitle.trim() || !newDesc.trim() || isSubmitting) return;
    setIsSubmitting(true);
    try {
      await createProject(
        newTitle.trim(), 
        newDesc.trim(), 
        newBudget, 
        newDeadline, 
        newClient, 
        newWebsiteUrl.trim()
      );
      setShowCreateModal(false);
      setNewTitle('');
      setNewDesc('');
      setNewWebsiteUrl('');
    } catch (err) {
      console.error(err);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleInlineAddTask = async (projectId: string) => {
    if (!newTaskTitle.trim()) return;
    await createTask({
      projectId,
      title: newTaskTitle.trim(),
      description: 'وظیفه سریع ایجاد شده از جدول پروژه‌ها',
      department: 'ui_ux',
      assignedMemberIds: currentUser?.id ? [currentUser.id] : [],
      priority: 'medium',
      status: 'pending',
      startDate: new Date().toISOString().slice(0,10)
    });
    setNewTaskTitle('');
  };

  const handleCopyClientLink = () => {
    const token=selectedProject?.portalToken || selectedProject?.clientPortalToken;
    if(!token) return;
    navigator.clipboard?.writeText(window.location.origin+'/?portalToken='+encodeURIComponent(token));
    setCopiedLink(true);
    setTimeout(() => setCopiedLink(false), 2500);
  };

  const toggleSeoItem = (id: string) => {
    setSeoChecklist(prev => prev.map(item => item.id === id ? { ...item, completed: !item.completed } : item));
  };

  const toggleFeedbackStatus = (id: string) => {
    setClientFeedbacks(prev => prev.map(fb => fb.id === id ? { ...fb, status: fb.status === 'resolved' ? 'pending' : 'resolved' } : fb));
  };

  // Filtered Projects
  const filteredProjects = useMemo(() => {
    const safeProjects = projects || [];
    const safeTasks = tasks || [];
    return safeProjects.filter(p => {
      if (!p) return false;
      const matchesSearch = 
        (p.title || '').toLowerCase().includes(searchQuery.toLowerCase()) ||
        (p.clientName || '').toLowerCase().includes(searchQuery.toLowerCase()) ||
        (p.websiteUrl && p.websiteUrl.toLowerCase().includes(searchQuery.toLowerCase()));

      const status = getProjectStatus(p);
      const matchesStatus = statusFilter === 'all' || status === statusFilter;

      let matchesMember = true;
      if (selectedMemberFilter !== 'all') {
        const projTasks = safeTasks.filter(t => t && t.projectId === p.id);
        matchesMember = projTasks.some(t => t && t.assignedTo === selectedMemberFilter);
      }

      return matchesSearch && matchesStatus && matchesMember;
    }).sort((a, b) => {
      if (sortKey === 'name') {
        return a.title.localeCompare(b.title, 'fa');
      } else if (sortKey === 'progress') {
        return b.progress - a.progress;
      } else if (sortKey === 'deadline') {
        return a.deadline.localeCompare(b.deadline);
      }
      return 0;
    });
  }, [projects, searchQuery, statusFilter, selectedMemberFilter, sortKey, tasks]);

  // Grouping Projects logically for Accordions
  const groupedProjects = useMemo(() => {
    const thisMonthList: Project[] = [];
    const nextMonthList: Project[] = [];

    // Determine current Jalali year and month dynamically
    let currentJalaliYear = 1405;
    let currentJalaliMonth = 4;
    try {
      const parts = new Intl.DateTimeFormat('fa-IR-u-nu-latn').format(new Date()).split('/');
      currentJalaliYear = parseInt(parts[0], 10) || 1405;
      currentJalaliMonth = parseInt(parts[1], 10) || 4;
    } catch {
      currentJalaliYear = 1405;
      currentJalaliMonth = 4;
    }

    filteredProjects.forEach(p => {
      const status = getProjectStatus(p);
      // Exclude completed or archived projects from operations view (moved strictly to ProjectsManagerView archive tab)
      if (status === 'completed' || p.progress === 100) {
        return;
      }

      let projYear = currentJalaliYear;
      let projMonth = currentJalaliMonth;

      if (p.deadline) {
        const latinDeadline = p.deadline.replace(/[۰-۹]/g, d => '۰۱۲۳۴۵۶۷۸۹'.indexOf(d).toString());
        const parts = latinDeadline.split('/');
        if (parts.length >= 2) {
          projYear = parseInt(parts[0], 10) || currentJalaliYear;
          projMonth = parseInt(parts[1], 10) || currentJalaliMonth;
        }
      }

      // Strict exclusivity: Current or past due month -> thisMonthList, Future months -> nextMonthList
      if (projYear < currentJalaliYear || (projYear === currentJalaliYear && projMonth <= currentJalaliMonth)) {
        thisMonthList.push(p);
      } else {
        nextMonthList.push(p);
      }
    });

    return [
      {
        key: 'this_month',
        title: 'پروژه‌های این ماه',
        subtitle: 'پروژه‌های فعال با سررسید جاری',
        colorBadge: 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border-emerald-500/30',
        projects: thisMonthList
      },
      {
        key: 'next_month',
        title: 'پروژه‌های ماه آینده',
        subtitle: 'پروژه‌های برنامه‌ریزی شده فاز بعدی',
        colorBadge: 'bg-blue-500/15 text-blue-600 dark:text-blue-400 border-blue-500/30',
        projects: nextMonthList
      }
    ];
  }, [filteredProjects]);

  // Render Status Pill Helper
  const renderStatusPill = (status: string, project: Project) => {
    let label = 'در حال انجام';
    let classes = 'bg-amber-500/15 text-amber-600 dark:text-amber-400 border-amber-500/25';

    if (status === 'completed') {
      label = 'تکمیل شده';
      classes = 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border-emerald-500/25';
    } else if (status === 'blocked') {
      label = 'مسدود / گیرکرده';
      classes = 'bg-rose-500/15 text-rose-600 dark:text-rose-400 border-rose-500/25';
    } else if (status === 'review') {
      label = 'در حال بررسی';
      classes = 'bg-blue-500/15 text-blue-600 dark:text-blue-400 border-blue-500/25';
    }

    const isOpen = statusPopoverProjectId === project.id;

    return (
      <div className="relative inline-block text-start">
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            if (isOpen) {
              setStatusPopoverProjectId(null);
              setStatusPopoverCoords(null);
            } else {
              const rect = e.currentTarget.getBoundingClientRect();
              const right = Math.max(12, window.innerWidth - rect.right);
              const top = rect.bottom + 6;
              setStatusPopoverCoords({ top, right });
              setStatusPopoverProjectId(project.id);
            }
          }}
          className={`px-3 py-1 rounded-full text-[11px] font-black border transition-all cursor-pointer flex items-center gap-1.5 shadow-2xs hover:scale-[1.02] ${classes}`}
        >
          <span className="w-1.5 h-1.5 rounded-full bg-current animate-pulse" />
          <span>{label}</span>
          <ChevronDown size={11} className="opacity-70" />
        </button>

        {isOpen && statusPopoverCoords && createPortal(
          <div className="fixed inset-0 z-[100] font-sans">
            <div 
              className="fixed inset-0 bg-transparent" 
              onClick={(e) => {
                e.stopPropagation();
                setStatusPopoverProjectId(null);
                setStatusPopoverCoords(null);
              }} 
            />

            <div 
              style={{
                position: 'fixed',
                top: `${statusPopoverCoords.top}px`,
                right: `${statusPopoverCoords.right}px`,
              }}
              className="z-[101] w-36 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl shadow-2xl p-1.5 text-xs space-y-1 animate-in fade-in zoom-in-95 duration-150"
            >
              <button
                onClick={() => {
                  setProjectStatus(project.id, 'completed');
                  setStatusPopoverProjectId(null);
                  setStatusPopoverCoords(null);
                }}
                className="w-full text-start px-2.5 py-1.5 rounded-lg text-emerald-600 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 font-bold flex items-center justify-between cursor-pointer"
              >
                <span>تکمیل شده</span>
                {status === 'completed' && <Check size={12} />}
              </button>
              <button
                onClick={() => {
                  setProjectStatus(project.id, 'inprogress');
                  setStatusPopoverProjectId(null);
                  setStatusPopoverCoords(null);
                }}
                className="w-full text-start px-2.5 py-1.5 rounded-lg text-amber-600 dark:text-amber-400 hover:bg-amber-50 dark:hover:bg-amber-950/40 font-bold flex items-center justify-between cursor-pointer"
              >
                <span>در حال انجام</span>
                {status === 'inprogress' && <Check size={12} />}
              </button>
              <button
                onClick={() => {
                  setProjectStatus(project.id, 'blocked');
                  setStatusPopoverProjectId(null);
                  setStatusPopoverCoords(null);
                }}
                className="w-full text-start px-2.5 py-1.5 rounded-lg text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 font-bold flex items-center justify-between cursor-pointer"
              >
                <span>مسدود / گیرکرده</span>
                {status === 'blocked' && <Check size={12} />}
              </button>
              <button
                onClick={() => {
                  setProjectStatus(project.id, 'review');
                  setStatusPopoverProjectId(null);
                  setStatusPopoverCoords(null);
                }}
                className="w-full text-start px-2.5 py-1.5 rounded-lg text-blue-600 dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-950/40 font-bold flex items-center justify-between cursor-pointer"
              >
                <span>در حال بررسی</span>
                {status === 'review' && <Check size={12} />}
              </button>
            </div>
          </div>,
          document.body
        )}
      </div>
    );
  };

  // Member Avatar Stack Helper
  const renderAvatarStack = (project: Project) => {
    const projTasks = (tasks || []).filter(t => t && t.projectId === project.id);
    const assignedNames = Array.from(new Set(projTasks.map(t => t.assignedTo))).filter(Boolean);
    
    const safeMembers = teamMembers || [];
    const displayMembers = assignedNames.length > 0 
      ? safeMembers.filter(m => m && assignedNames.includes(m.name))
      : safeMembers.slice(0, 3);

    return (
      <div className="flex items-center -space-x-2 space-x-reverse">
        {displayMembers.slice(0, 3).map((member, idx) => (
          <div
            key={member.id || idx}
            className="group relative"
          >
            <div className="w-7 h-7 rounded-full bg-gradient-to-tr from-blue-600 to-blue-700 border-2 border-white dark:border-slate-900 text-white font-black text-[10px] flex items-center justify-center shadow-2xs hover:z-10 transition-transform hover:scale-110 cursor-pointer">
              {member.name ? member.name.substring(0, 1) : 'م'}
            </div>
            
            <div className="absolute bottom-full right-1/2 translate-x-1/2 mb-1.5 hidden group-hover:flex flex-col items-center z-50 pointer-events-none whitespace-nowrap">
              <div className="bg-slate-900 text-white text-[10px] font-extrabold px-2 py-1 rounded-md shadow-lg border border-slate-700">
                {member.name} ({member.department || 'متخصص'})
              </div>
              <div className="w-2 h-2 bg-slate-900 rotate-45 -mt-1" />
            </div>
          </div>
        ))}

        {displayMembers.length > 3 && (
          <div className="w-7 h-7 rounded-full bg-slate-100 dark:bg-slate-800 border-2 border-white dark:border-slate-900 text-slate-600 dark:text-slate-300 font-extrabold text-[9px] flex items-center justify-center shadow-2xs font-mono">
            +{toPersianDigits(displayMembers.length - 3)}
          </div>
        )}
      </div>
    );
  };

  if (activeTab === 'team') {
    return <SpecialistsView />;
  }

  // One menu for the whole projects area; each tab's content brings its own title.
  const navTabs: { id: NavigationTab; label: string; icon: React.ElementType; active: boolean }[] = [
    { id: 'overview', label: t('همه پروژه‌ها'), icon: Folder, active: activeTab === 'overview' || activeTab === 'active_projects' },
    { id: 'tasks', label: t('وظایف و زمان‌بندی'), icon: CheckSquare, active: activeTab === 'tasks' },
    { id: 'content-seo', label: t('چک‌لیست و کنترل کیفیت'), icon: FileCheck, active: activeTab === 'content-seo' },
    { id: 'files', label: t('فایل‌ها و مدارک'), icon: FolderOpen, active: activeTab === 'files' },
    { id: 'portal', label: t('بازخورد کارفرمایان'), icon: UserCheck, active: activeTab === 'portal' || activeTab === 'feedback' },
  ];
  const portalProject = (selectedProject && selectedProject.id !== 'no_project' ? projects.find(row => row.id === selectedProject.id) : undefined) || projects[0];

  return (
    <div className="w-full font-sans text-start space-y-5">
      <div role="tablist" aria-label={t('بخش‌های پروژه‌ها')} className="tab-scroller page-bleed items-center gap-2 pb-1 select-none">
        {navTabs.map(tab => {
          const Icon = tab.icon;
          return (
            <button key={tab.id} type="button" role="tab" aria-selected={tab.active} onClick={() => handleTabChange(tab.id)}
              className={`px-4 py-2 rounded-xl text-xs sm:text-sm font-medium flex items-center gap-2 whitespace-nowrap transition-all cursor-pointer ${
                tab.active
                  ? 'bg-blue-600 text-white shadow-md'
                  : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700/60 border border-slate-200/80 dark:border-slate-700/80'
              }`}>
              <Icon size={16} />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      <div className="w-full min-w-0 space-y-6">
        {activeTab === 'overview' && (
          <>
            <ProjectsManagerView initialStatusFilter="all" onOpenCreateModal={openNewProjectModal} />
            {selectedProject?.id && selectedProject.id !== 'no_project' && <ProjectFilesTab title={`فایل‌های پروژهٔ «${selectedProject.title}»`} />}
          </>
        )}
        {activeTab === 'active_projects' && <ProjectsManagerView initialStatusFilter="active" onOpenCreateModal={openNewProjectModal} />}
        {activeTab === 'files' && <ProjectFilesTab />}
        {/* The selected project's client portal: its link, what the client sees and the feedback they leave. */}
        {(activeTab === 'portal' || activeTab === 'feedback') && (
          portalProject ? (
            <div className="space-y-4">
              {projects.length > 1 && (
                <label className="flex flex-wrap items-center gap-2 text-xs font-bold text-slate-600 dark:text-slate-300">
                  <span>{t('پروژه:')}</span>
                  <select value={portalProject.id} onChange={event => { const next = projects.find(row => row.id === event.target.value); if (next) setSelectedProject(next); }}
                    className="h-9 min-w-56 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-bold text-slate-700 dark:text-slate-200 focus:outline-none focus:border-blue-500 cursor-pointer">
                    {projects.map(row => <option key={row.id} value={row.id}>{row.title}</option>)}
                  </select>
                </label>
              )}
              <ClientPortalView projectOverride={portalProject} />
            </div>
          ) : <p className="p-8 text-center text-xs text-slate-500 dark:text-slate-400 rounded-2xl border border-dashed border-slate-200 dark:border-slate-800">{t('هنوز پروژه‌ای ثبت نشده است.')}</p>
        )}
        {activeTab === 'tasks' && <TasksAndSchedulingView />}
        {activeTab === 'content-seo' && <DeliveryBoards />}
        {activeTab === 'team' && <SpecialistsView />}
      </div>
    </div>
  );
};
