'use client';

import { useEffect, useState, useMemo } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { collection, doc, getDoc, onSnapshot, writeBatch, deleteDoc, getDocs, query, where, updateDoc, orderBy, limit, serverTimestamp } from 'firebase/firestore';
import { db, auth } from '@/lib/firebase';
import type { Student, PendingStudent, ClassType, Company, QuestHub, Chapter, Teacher, Guild } from '@/lib/data';
import { TeacherHeader } from "@/components/teacher/teacher-header";
import { StudentList } from "@/components/teacher/student-list";
import { StudentListAsRows } from '@/components/teacher/student-list-as-rows';
import { Skeleton } from '@/components/ui/skeleton';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuLabel,
  DropdownMenuCheckboxItem
} from "@/components/ui/dropdown-menu"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog"
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { useToast } from '@/hooks/use-toast';
import { Loader2, Star, Coins, UserX, Swords, BookOpen, Wrench, ChevronDown, Copy, Check, X, Bell, SortAsc, Trash2, DatabaseZap, BookHeart, Users, ShieldAlert, Gift, Gamepad2, School, Archive, Briefcase, Eye, EyeOff, MessageSquare, Heart, Zap as ZapIcon, Trophy, HeartPulse, Filter, Moon, UserCheck, LogOut, Save, BarChart, Search, Rows, LayoutGrid, MessagesSquare, Send, Dna, RefreshCcw } from 'lucide-react';
import { logGameEvent } from '@/lib/gamelog';
import { onAuthStateChanged, type User, signOut } from 'firebase/auth';
import { setMeditationStatus, toggleStudentVisibility, setBulkMeditationStatus, releaseAllFromMeditation } from '@/ai/flows/manage-student';
import { TeacherMessageCenter } from '@/components/teacher/teacher-message-center';
import { restoreAllStudentsHp, restoreAllStudentsMp } from '@/ai/flows/manage-class';
import { SetQuestProgressDialog } from '@/components/teacher/set-quest-progress-dialog';
import { updateDailyReminder } from '@/ai/flows/manage-teacher';
import { Textarea } from '@/components/ui/textarea';
import { getGlobalSettings } from '@/ai/flows/manage-settings';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { ScrollArea } from '@/components/ui/scroll-area';
import { updateStudentStats, logBestowRewards, setGoldToZero, setXpToZero } from '@/ai/flows/manage-student-stats';
import { TeacherNotesDialog } from '@/components/teacher/teacher-notes-dialog';
import { HpMpDialog } from '@/components/teacher/hp-mp-dialog';
import { ImpersonationBanner } from '@/components/dashboard/impersonation-banner';
import type { Permissions } from '@/app/teacher/profile/page';
import { useGuild } from '@/context/GuildContext';
import { InstantBroadcastDialog } from '@/components/teacher/instant-broadcast-dialog';
import { resetAllDailies } from '@/ai/flows/manage-duels';

interface TeacherData extends Teacher {
    classCode: string;
    pendingCleanupBattleId?: string;
    hasUnreadTeacherMessages?: boolean;
    dailyReminderTitle?: string;
    dailyReminderMessage?: string;
    isDailyReminderActive?: boolean;
    lastSeenBroadcastTimestamp?: any;
    isNewlyRegistered?: boolean;
    levelingTable?: { [level: number]: number };
    permissions?: Permissions;
}

type SortOrder = 'studentName' | 'characterName' | 'xp' | 'class' | 'company' | 'inMeditation';
type ViewMode = 'card' | 'list'; // New ViewMode type

const isValidSortOrder = (value: any): value is SortOrder => {
  const validSortOrders: SortOrder[] = ['studentName', 'characterName', 'xp', 'class', 'company', 'inMeditation'];
  return validSortOrders.includes(value);
};

export default function Dashboard() {
  const [students, setStudents] = useState<Student[]>([]);
  const [pendingStudents, setPendingStudents] = useState<PendingStudent[]>([]);
  const [hubs, setHubs] = useState<QuestHub[]>([]);
  const [chapters, setChapters] = useState<Chapter[]>([]);
  const [companies, setCompanies] = useState<Company[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [selectedStudents, setSelectedStudents] = useState<string[]>([]);
  const [awardReason, setAwardReason] = useState('');
  const [xpAmount, setXpAmount] = useState<number | string>('');
  const [goldAmount, setGoldAmount] = useState<number | string>('');
  const [isAwarding, setIsAwarding] = useState(false);
  const [isRewardsDialogOpen, setIsRewardsDialogOpen] = useState(false);
  const [isApprovalDialogOpen, setIsApprovalDialogOpen] = useState(false);
  const [isQuestProgressOpen, setIsQuestProgressOpen] = useState(false);
  const [isHpMpDialogOpen, setIsHpMpDialogOpen] = useState(false);
  const [hpMpDialogMode, setHpMpDialogMode] = useState<'restore' | 'remove'>('restore');
  const [teacher, setTeacher] = useState<User | null>(null);
  const [teacherData, setTeacherData] = useState<TeacherData | null>(null);
  const [teacherUidToUse, setTeacherUidToUse] = useState<string | null>(null);
  const [isCoTeacher, setIsCoTeacher] = useState(false);
  const [onlineUids, setOnlineUids] = useState<string[]>([]);
  const [isAdminPreview, setIsAdminPreview] = useState(false);
  const router = useRouter();
  const searchParams = useSearchParams();

  const { activeGuild, guilds } = useGuild();

  const [showWelcomeDialog, setShowWelcomeDialog] = useState(false);
  const [showBetaWelcomeDialog, setShowBetaWelcomeDialog] = useState(false);
  const [showHidden, setShowHidden] = useState(false);
  const [viewMode, setViewMode] = useState<ViewMode>('card'); 
  
  const [sortOrder, setSortOrder] = useState<SortOrder>(() => {
    if (typeof window !== 'undefined') {
      const savedSortOrder = localStorage.getItem('teacherDashboardSortOrder');
      if (savedSortOrder && isValidSortOrder(savedSortOrder)) {
        return savedSortOrder;
      }
    }
    return 'studentName';
  });
  
  const [companyFilters, setCompanyFilters] = useState<string[]>([]);

  const { toast } = useToast();
  
  const [isMessageCenterOpen, setIsMessageCenterOpen] = useState(false);
  const [initialStudentToView, setInitialStudentToView] = useState<Student | null>(null);
  
  const [isReminderDialogOpen, setIsReminderDialogOpen] = useState(false);
  const [reminderTitle, setReminderTitle] = useState('');
  const [reminderMessage, setReminderMessage] = useState('');
  const [isReminderActive, setIsReminderActive] = useState(true);
  const [isSavingReminder, setIsSavingReminder] = useState(false);

  const [isRegenDialogOpen, setIsRegenDialogOpen] = useState(false);
  const [regenPercentage, setRegenPercentage] = useState<number | string>(0);
  const [isSavingRegen, setIsSavingRegen] = useState(false);
  
  const [isBroadcastDialogOpen, setIsBroadcastDialogOpen] = useState(false);
  const [broadcastMessage, setBroadcastMessage] = useState('');
  const [isBroadcastDialogOpenV2, setIsBroadcastDialogOpenV2] = useState(false);
  
  const [isBulkMeditationOpen, setIsBulkMeditationOpen] = useState(false);
  const [bulkMeditationMessage, setBulkMeditationMessage] = useState('');
  const [bulkMeditationDuration, setBulkMeditationDuration] = useState<number | string>('');

  const [isReleasingAll, setIsReleasingAll] = useState(false);

  const [searchTerm, setSearchTerm] = useState('');

  const [isAssignGuildOpen, setIsAssignGuildOpen] = useState(false);
  const [studentToAssign, setStudentToAssign] = useState<Student | null>(null);
  const [destinationGuildId, setDestinationGuildId] = useState<string | null>(null);
  const [isAssigning, setIsAssigning] = useState(false);
  const [studentsToUpdate, setStudentsToUpdate] = useState<Student[]>([]);

    const [isConfirmingZero, setIsConfirmingZero] = useState<'gold' | 'xp' | null>(null);
    const [isResetAllDailiesConfirmOpen, setIsResetAllDailiesConfirmOpen] = useState(false);
    const [isResettingAllDailies, setIsResettingAllDailies] = useState(false);

    useEffect(() => {
        if (typeof window !== 'undefined') {
            const savedViewMode = localStorage.getItem('teacherDashboardViewMode') as ViewMode;
            if (savedViewMode === 'list' || savedViewMode === 'card') {
                setViewMode(savedViewMode);
            }
            const savedFilters = localStorage.getItem('teacherDashboardCompanyFilters');
            if (savedFilters) {
              setCompanyFilters(JSON.parse(savedFilters));
            } else {
              setCompanyFilters(['all']);
            }
        }
    }, []);

    useEffect(() => {
        if (typeof window !== 'undefined') {
            localStorage.setItem('teacherDashboardViewMode', viewMode);
        }
    }, [viewMode]);

  useEffect(() => {
    if (typeof window !== 'undefined') {
      localStorage.setItem('teacherDashboardSortOrder', sortOrder);
    }
  }, [sortOrder]);
  
  useEffect(() => {
    if (typeof window !== 'undefined') {
        localStorage.setItem('teacherDashboardCompanyFilters', JSON.stringify(companyFilters));
    }
  }, [companyFilters]);

    useEffect(() => {
        if (activeGuild) {
            setCompanyFilters(['all']);
        }
    }, [activeGuild]);


  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async user => {
        if (!user) {
            router.push('/teacher/login');
            return;
        }

        const adminRef = doc(db, 'admins', user.uid);
        const adminSnap = await getDoc(adminRef);
        const isAdmin = adminSnap.exists();
        const viewingTeacherId = searchParams.get('teacherId');

        let effectiveUser = user;
        let teacherIdToUseForData: string | null = null;
        let docRefForPerms;

        if (isAdmin && viewingTeacherId) {
            teacherIdToUseForData = viewingTeacherId;
            docRefForPerms = doc(db, 'teachers', viewingTeacherId);
            setIsAdminPreview(true);
            effectiveUser = { uid: viewingTeacherId } as User;
        } else {
            const userDocSnap = await getDoc(doc(db, 'teachers', user.uid));
            if (userDocSnap.exists()) {
                const userData = userDocSnap.data();
                if (userData.accountType === 'co-teacher') {
                    teacherIdToUseForData = userData.mainTeacherUid;
                    setIsCoTeacher(true);
                    docRefForPerms = userDocSnap.ref;
                } else {
                    teacherIdToUseForData = user.uid;
                    setIsCoTeacher(false);
                    docRefForPerms = userDocSnap.ref;
                }
            }
        }
        
        setTeacher(effectiveUser);
        setTeacherUidToUse(teacherIdToUseForData);

        if (docRefForPerms) {
            const unsubPerms = onSnapshot(docRefForPerms, (teacherPermsSnap) => {
                 if (teacherPermsSnap.exists()) {
                    const data = teacherPermsSnap.data() as TeacherData;
                    setTeacherData(data);
                    setReminderTitle(data.dailyReminderTitle || "A Hero's Duty Awaits!");
                    setReminderMessage(data.dailyReminderMessage || "Greetings, adventurer! A new day dawns, and the realm of Luminaria has a quest with your name on it. Your legend will not write itself!\\n\\nEmbark on a chapter from the World Map to continue your training. For each quest you complete, you will be rewarded with valuable **Experience (XP)** to grow stronger and **Gold** to fill your coffers.\\n\\nYour next great deed awaits!");
                    setIsReminderActive(data.isDailyReminderActive ?? true);
                    if (data.isNewlyRegistered && !isCoTeacher && !isAdmin) {
                        getGlobalSettings().then(settings => {
                            if(settings.isFeedbackPanelVisible) {
                                setShowBetaWelcomeDialog(true);
                            } else {
                                setShowWelcomeDialog(true);
                            }
                        });
                    }
                 }
            });
            return () => unsubPerms();
        }
    });

    return () => unsubscribe();
  }, [searchParams, router]);

  useEffect(() => {
    if (!teacherUidToUse || !teacher) return;
    
    let unsubscribers: any[] = [];
    
    const setupListeners = async () => {
        setIsLoading(true);

        const mainTeacherRef = doc(db, 'teachers', teacherUidToUse);
        unsubscribers.push(onSnapshot(mainTeacherRef, (teacherSnap) => {
            if (teacherSnap.exists() && isCoTeacher) {
                const mainData = teacherSnap.data() as TeacherData;
                setTeacherData(prev => prev ? ({
                    ...mainData, 
                    ...prev, 
                }) : mainData);
            }
        }));

        unsubscribers.push(onSnapshot(collection(db, "teachers", teacherUidToUse, "students"), (snapshot) => {
            const studentData = snapshot.docs.map(doc => ({ uid: doc.id, ...doc.data() } as Student));
            setStudents(studentData);
            setIsLoading(false);
        }));
        
        unsubscribers.push(onSnapshot(collection(db, "teachers", teacherUidToUse, "pendingStudents"), (snapshot) => {
            setPendingStudents(snapshot.docs.map(doc => ({ ...doc.data() } as PendingStudent)));
        }));
        
        unsubscribers.push(onSnapshot(collection(db, 'teachers', teacherUidToUse, 'companies'), (snapshot) => {
            const companiesData = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as Company));
            setCompanies(companiesData.sort((a,b) => a.name.localeCompare(b.name)));
        }));

        unsubscribers.push(onSnapshot(doc(db, 'teachers', teacherUidToUse, 'presence', 'online'), (presenceSnap) => {
            const presenceData = presenceSnap.exists() ? presenceSnap.data().onlineStatus || {} : {};
            const uids = Object.keys(presenceData).filter(uid => presenceData[uid]?.state === 'online');
            setOnlineUids(uids);
        }));
        
        unsubscribers.push(onSnapshot(query(collection(db, 'teachers', teacherUidToUse, 'questHubs'), orderBy('hubOrder')), (snapshot) => {
            setHubs(snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as QuestHub)))
        }));
        
        unsubscribers.push(onSnapshot(query(collection(db, 'teachers', teacherUidToUse, 'chapters')), (snapshot) => {
            setChapters(snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as Chapter)))
        }));
    }
    
    setupListeners();

    return () => {
      unsubscribers.forEach(unsub => unsub && unsub());
    };
  }, [teacherUidToUse, teacher, isCoTeacher]);

  const sortedStudents = useMemo(() => {
    let filteredStudents = students.filter(s => !s.isArchived && (showHidden ? s.isHidden : !s.isHidden));
    
    if (activeGuild) {
      if (activeGuild.isPrimary) {
        const secondaryGuildIds = guilds.filter(g => !g.isPrimary).map(g => g.id);
        filteredStudents = filteredStudents.filter(s => !s.guildId || !secondaryGuildIds.includes(s.guildId));
      } else {
        filteredStudents = filteredStudents.filter(s => s.guildId === activeGuild.id);
      }
    }

    if (searchTerm.trim() !== '') {
        const lowercasedQuery = searchTerm.toLowerCase();
        filteredStudents = filteredStudents.filter(student =>
            student.studentName.toLowerCase().includes(lowercasedQuery) ||
            student.characterName.toLowerCase().includes(lowercasedQuery)
        );
    }

    if (!companyFilters.includes('all')) {
        filteredStudents = filteredStudents.filter(s => {
            const isFreelancer = !s.companyId;
            if (companyFilters.includes('freelancers') && isFreelancer) {
                return true;
            }
            if (s.companyId && companyFilters.includes(s.companyId)) {
                return true;
            }
            return false;
        });
    }

    switch(sortOrder) {
      case 'studentName':
        return { type: 'flat', data: [...filteredStudents].sort((a, b) => a.studentName.localeCompare(b.studentName)) };
      case 'characterName':
        return { type: 'flat', data: [...filteredStudents].sort((a, b) => a.characterName.localeCompare(b.characterName)) };
      case 'xp':
        return { type: 'flat', data: [...filteredStudents].sort((a, b) => (b.xp || 0) - (a.xp || 0)) };
      case 'class':
        const classOrder: ClassType[] = ['Guardian', 'Healer', 'Mage'];
        return { type: 'flat', data: [...filteredStudents].sort((a, b) => classOrder.indexOf(a.class) - classOrder.indexOf(b.class)) };
      case 'inMeditation':
        return { type: 'flat', data: [...filteredStudents].sort((a, b) => {
            const aMeditating = a.isInMeditationChamber ?? false;
            const bMeditating = b.isInMeditationChamber ?? false;
            if (aMeditating && !bMeditating) return -1;
            if (!aMeditating && bMeditating) return 1;
            return a.studentName.localeCompare(b.studentName);
        })};
      case 'company':
        const grouped: { [companyId: string]: Student[] } = {};
        const freelancers: Student[] = [];

        filteredStudents.forEach(student => {
            if (student.companyId && companies.find(c => c.id === student.companyId)) {
                if (!grouped[student.companyId]) {
                    grouped[student.companyId] = [];
                }
                grouped[student.companyId].push(student);
            } else {
                freelancers.push(student);
            }
        });
        
        for (const companyId in grouped) {
            grouped[companyId].sort((a, b) => a.characterName.localeCompare(b.characterName));
        }
        
        freelancers.sort((a, b) => a.characterName.localeCompare(b.characterName));

        const sortedCompanyIds = companies
            .filter(c => grouped[c.id])
            .map(c => c.id);

        return { type: 'grouped', data: grouped, freelancers, companyOrder: sortedCompanyIds };
      default:
        return { type: 'flat', data: filteredStudents };
    }
  }, [students, sortOrder, companies, showHidden, companyFilters, searchTerm, activeGuild, guilds]);
  
  const guildSpecificHubs = useMemo(() => {
    if (!activeGuild) return [];
    return hubs.filter(hub => {
        if (activeGuild.isPrimary) {
            return !hub.guildId || hub.guildId === 'primary';
        }
        return hub.guildId === activeGuild.id;
    });
  }, [hubs, activeGuild]);

  const guildSpecificChapters = useMemo(() => {
    const hubIds = new Set(guildSpecificHubs.map(h => h.id));
    return chapters.filter(chapter => hubIds.has(chapter.hubId));
  }, [chapters, guildSpecificHubs]);

  const handleCompanyFilterChange = (filterId: string) => {
    if (filterId === 'all') {
        setCompanyFilters(['all']);
        return;
    }

    setCompanyFilters(prev => {
        const newFilters = prev.filter(f => f !== 'all');
        if (newFilters.includes(filterId)) {
            const nextFilters = newFilters.filter(f => f !== filterId);
            return nextFilters.length === 0 ? ['all'] : nextFilters;
        } else {
            return [...newFilters, filterId];
        }
    });
  };

  const handleToggleStudentSelection = (uid: string) => {
    setSelectedStudents(prev =>
      prev.includes(uid) ? prev.filter(id => id !== uid) : [...prev, uid]
    );
  };
  
    const getVisibleStudentUids = () => {
        if (sortedStudents.type === 'flat') {
            return sortedStudents.data.map(s => s.uid);
        } else { // grouped
            const allVisibleStudents = [...sortedStudents.freelancers];
            Object.values(sortedStudents.data).forEach(companyMembers => {
                allVisibleStudents.push(...companyMembers);
            });
            return allVisibleStudents.map(s => s.uid);
        }
    };


    const handleSelectAllToggle = () => {
        const allVisibleUids = getVisibleStudentUids();
        const allSelected = allVisibleUids.length > 0 && allVisibleUids.every(uid => selectedStudents.includes(uid));

        if (allSelected) {
            setSelectedStudents(prev => prev.filter(uid => !allVisibleUids.includes(uid)));
        } else {
            setSelectedStudents(prev => [...new Set([...prev, ...allVisibleUids])]);
        }
    };


  const handleAwardRewards = async () => {
      if (!teacherUidToUse) return;
      const xpValue = Number(xpAmount) || 0;
      const goldValue = Number(goldAmount) || 0;

      if (xpValue === 0 && goldValue === 0) {
          toast({ variant: 'destructive', title: 'Invalid Amount', description: 'Please enter a non-zero amount for XP or Gold.' });
          return;
      }
      if (selectedStudents.length === 0) {
          toast({ variant: 'destructive', title: 'No Students Selected', description: 'Please select at least one student.' });
          return;
      }

      setIsAwarding(true);
      
      try {
          const updateResult = await updateStudentStats({
              teacherUid: teacherUidToUse,
              studentUids: selectedStudents,
              xp: xpValue,
              gold: goldValue,
              reason: awardReason || 'Rewards bestowed by the Guild Leader.',
          });

          if (!updateResult.success) {
              throw new Error(updateResult.error || "Failed to update stats.");
          }

          toast({
              title: 'Rewards Bestowed!',
              description: `Successfully awarded rewards to ${updateResult.studentCount} student(s).`,
          });
          
          if (updateResult.maxLevelCount && updateResult.maxLevelCount > 0) {
              toast({
                  variant: 'default',
                  title: 'Note',
                  description: `${updateResult.maxLevelCount} student(s) are at the max level and did not receive XP.`,
              });
          }

          setSelectedStudents([]);
          setXpAmount('');
          setGoldAmount('');
          setAwardReason('');
          setIsRewardsDialogOpen(false);
      } catch (error: any) {
          console.error("Error awarding rewards: ", error);
          toast({ variant: 'destructive', title: 'Update Failed', description: error.message || 'Could not bestow rewards. Please try again.' });
      } finally {
          setIsAwarding(false);
      }
  };

  const copyClassCode = () => {
    if (teacherData?.classCode) {
        navigator.clipboard.writeText(teacherData.classCode);
        toast({ title: "Guild Code Copied!", description: "You can now share it with your students." });
    }
  }

  const handleCloseWelcomeDialogs = async () => {
    setShowWelcomeDialog(false);
    setShowBetaWelcomeDialog(false);
    if (teacher) {
        // We only want to run this update once, so we check if the flag is actually set.
        const teacherRef = doc(db, 'teachers', teacher.uid);
        const teacherSnap = await getDoc(teacherRef);
        if (teacherSnap.exists() && teacherSnap.data().isNewlyRegistered) {
            await updateDoc(teacherRef, { isNewlyRegistered: false });
        }
    }
  };

  const handleApproval = async (pendingStudent: PendingStudent, isApproved: boolean) => {
    if (!teacherUidToUse) return;
    const { uid } = pendingStudent;
  
    const pendingStudentRef = doc(db, 'teachers', teacherUidToUse, 'pendingStudents', uid);
  
    if (isApproved) {
      const { status, requestedAt, ...newStudentData } = pendingStudent;
      const newStudent: Student = {
        ...newStudentData,
        backgroundUrl: '',
        xp: 0,
        gold: 0,
        level: 1,
        questProgress: {},
        hubsCompleted: 0,
        isNewlyRegistered: true,
        inBattle: false,
        inDuel: false,
        guildId: 'primary',
      };
      
      const newStudentRef = doc(db, 'teachers', teacherUidToUse, 'students', uid);
      
      const batch = writeBatch(db);
      batch.set(newStudentRef, newStudent);
      batch.delete(pendingStudentRef);
      
      await batch.commit();
      
      await updateDoc(doc(db, 'students', uid), { approved: true });
      
      await logGameEvent(teacherUidToUse, 'ACCOUNT', `${newStudent.studentName} (${newStudent.characterName}) was approved and joined the guild.`);
      toast({ title: "Hero Approved!", description: `${newStudent.characterName} has joined your guild.` });
    } else {
      await deleteDoc(pendingStudentRef);
      await deleteDoc(doc(db, 'students', uid));

      await logGameEvent(teacherUidToUse, 'ACCOUNT', `The application for ${pendingStudent.studentName} (${pendingStudent.characterName}) was rejected.`);
      toast({ title: "Request Rejected", description: `The request for ${pendingStudent.characterName} has been deleted. You may need to delete the user from Firebase Authentication manually if they should be prevented from re-registering.` });
    }
  
    if (pendingStudents.length === 1) {
      setIsApprovalDialogOpen(false);
    }
  };

  const handleClearAllBattleStatus = async (isAutoCleanup = false) => {
    if (!teacherUidToUse) return;
    
    if (!isAutoCleanup) {
        setIsAwarding(true);
    }

    const batch = writeBatch(db);
    try {
        const studentsInBattleQuery = query(collection(db, 'teachers', teacherUidToUse, 'students'), where('inBattle', '==', true));
        const studentsInBattleSnapshot = await getDocs(studentsInBattleQuery);
        let studentCount = 0;
        if (!studentsInBattleSnapshot.empty) {
            studentsInBattleSnapshot.forEach(doc => {
                batch.update(doc.ref, { inBattle: false });
                studentCount++;
            });
        }

        const liveBattleRef = doc(db, 'teachers', teacherUidToUse, 'liveBattles', 'active-battle');
        const subcollectionsToDelete = ['responses', 'powerActivations', 'battleLog', 'messages'];
        
        for (const subcollection of subcollectionsToDelete) {
            const subcollectionRef = collection(liveBattleRef, subcollection);
            const snapshot = await getDocs(subcollectionRef);
            if (!snapshot.empty) {
                snapshot.forEach(doc => batch.delete(doc.ref));
            }
        }
        batch.delete(liveBattleRef);

        const teacherRef = doc(db, 'teachers', teacherUidToUse);
        batch.update(teacherRef, { pendingCleanupBattleId: null });

        await batch.commit();

        if (!isAutoCleanup) {
            toast({ title: 'Battle Status Reset!', description: `Cleared active battle and reset ${studentCount} student(s).` });
        }

    } catch (error) {
        console.error("Error during nuclear battle reset:", error);
        if (!isAutoCleanup) {
            toast({ variant: 'destructive', title: 'Error', description: 'Could not perform the battle reset.' });
        }
    } finally {
        if (!isAutoCleanup) {
            setIsAwarding(false);
        }
    }
  };
  
  const handleOpenMessageCenter = (student?: Student) => {
    setInitialStudentToView(student || null);
    setIsMessageCenterOpen(true);
  };
  
  const handleRestoreAll = async (stat: 'hp' | 'mp') => {
      if (!teacherUidToUse) return;
      setIsAwarding(true);
      try {
          const result = stat === 'hp'
              ? await restoreAllStudentsHp(teacherUidToUse)
              : await restoreAllStudentsMp(teacherUidToUse);
          
          if (result.success) {
              toast({ title: 'Success!', description: result.message });
          } else {
              throw new Error(result.error);
          }
      } catch (error: any) {
          toast({ variant: 'destructive', title: 'Error', description: error.message });
      } finally {
          setIsAwarding(false);
      }
  }

  const handleSaveReminder = async () => {
    if (!teacherUidToUse) return;
    setIsSavingReminder(true);
    try {
        await updateDailyReminder({
            teacherUid: teacherUidToUse,
            title: reminderTitle,
            message: reminderMessage,
            isActive: isReminderActive,
        });
        toast({ title: 'Success', description: 'Daily reminder settings have been updated.' });
        setIsReminderDialogOpen(false);
    } catch (error: any) {
        toast({ variant: 'destructive', title: 'Error', description: error.message });
    } finally {
        setIsSavingReminder(false);
    }
  }

  const handleSaveRegen = async () => {
    if (!teacherUidToUse) return;
    const percentage = Number(regenPercentage);
    if (isNaN(percentage) || percentage < 0 || percentage > 100) {
        toast({ variant: 'destructive', title: 'Invalid Value', description: 'Please enter a number between 0 and 100.' });
        return;
    }
    setIsSavingRegen(true);
    try {
        await updateDoc(doc(db, 'teachers', teacherUidToUse), { dailyRegenPercentage: percentage });
        await logGameEvent(teacherUidToUse, 'GAMEMASTER', `Set daily HP/MP regeneration to ${percentage}%.`);
        toast({ title: 'Success', description: 'Daily regeneration rate updated.' });
        setIsRegenDialogOpen(false);
    } catch (error: any) {
        toast({ variant: 'destructive', title: 'Error', description: error.message });
    } finally {
        setIsSavingRegen(false);
    }
  }
  
    const handleBulkMeditation = async () => {
        if (!teacherUidToUse || selectedStudents.length === 0 || !bulkMeditationMessage.trim()) {
            toast({ variant: 'destructive', title: 'Missing Info', description: 'Please select students and enter a message.' });
            return;
        }
        setIsAwarding(true); // Re-use awarding state for loading
        try {
            const result = await setBulkMeditationStatus({
                teacherUid: teacherUidToUse,
                studentUids: selectedStudents,
                isInMeditation: true,
                message: bulkMeditationMessage,
                durationInMinutes: Number(bulkMeditationDuration) || undefined
            });
            if (result.success) {
                toast({ title: 'Success', description: `${selectedStudents.length} student(s) have been sent to the Meditation Chamber.` });
                setIsBulkMeditationOpen(false);
                setBulkMeditationMessage('');
                setBulkMeditationDuration('');
                setSelectedStudents([]);
            } else {
                throw new Error(result.error);
            }
        } catch (error: any) {
            toast({ variant: 'destructive', title: 'Error', description: error.message });
        } finally {
            setIsAwarding(false);
        }
    };

    const handleReleaseAll = async () => {
        if (!teacherUidToUse) return;
        setIsReleasingAll(true);
        try {
            const result = await releaseAllFromMeditation({ teacherUid: teacherUidToUse });
            if (result.success) {
                toast({ title: 'Success', description: result.message });
            } else {
                throw new Error(result.error);
            }
        } catch (error: any) {
             toast({ variant: 'destructive', title: 'Error', description: error.message });
        } finally {
            setIsReleasingAll(false);
        }
    };
    
    const handleResetAllDailies = async () => {
        if (!teacherUidToUse) return;
        setIsResettingAllDailies(true);
        try {
            const result = await resetAllDailies(teacherUidToUse);
            if (result.success) {
                toast({ title: "All Dailies Reset!", description: result.message });
            } else {
                throw new Error(result.error);
            }
        } catch (error: any) {
            toast({ variant: 'destructive', title: 'Reset Failed', description: error.message });
        } finally {
            setIsResettingAllDailies(false);
            setIsResetAllDailiesConfirmOpen(false);
        }
    };

    const handleAssignGuild = async () => {
        if (!teacherUidToUse || !studentToAssign || !destinationGuildId) return;
        setIsAssigning(true);
        try {
            const studentRef = doc(db, 'teachers', teacherUidToUse, 'students', studentToAssign.uid);
            await updateDoc(studentRef, { guildId: destinationGuildId, companyId: '' }); // Reset companyId
            toast({ title: "Student Moved", description: `${studentToAssign.characterName} has been assigned to the new guild.`});
            setIsAssignGuildOpen(false);
            setStudentToAssign(null);
            setDestinationGuildId(null);
        } catch (error: any) {
            toast({ variant: 'destructive', title: 'Error', description: 'Could not update student guild.' });
        } finally {
            setIsAssigning(false);
        }
    };

    const handleOpenAssignGuildDialog = (student: Student) => {
      setStudentToAssign(student);
      setIsAssignGuildOpen(true);
    };
    
    const handleOpenBulkQuestProgressDialog = () => {
        const selectedStudentObjects = getVisibleStudentUids()
            .filter(uid => selectedStudents.includes(uid))
            .map(uid => students.find(s => s.uid === uid))
            .filter((s): s is Student => s !== undefined);
        
        setStudentsToUpdate(selectedStudentObjects);
        setIsQuestProgressOpen(true);
    };

    const handleZeroStat = async () => {
        if (!teacherUidToUse || !isConfirmingZero || selectedStudents.length === 0) return;
        setIsAwarding(true);
        try {
            let result;
            if (isConfirmingZero === 'gold') {
                result = await setGoldToZero({ teacherUid: teacherUidToUse, studentUids: selectedStudents });
                toast({ title: 'Success!', description: `Gold for ${result.studentCount} student(s) has been set to 0.` });
            } else {
                result = await setXpToZero({ teacherUid: teacherUidToUse, studentUids: selectedStudents });
                toast({ title: 'Success!', description: `XP and stats for ${result.studentCount} student(s) have been reset to Level 1.` });
            }
            if (!result.success) throw new Error(result.error);
            setSelectedStudents([]);
        } catch (error: any) {
            toast({ variant: 'destructive', title: 'Action Failed', description: error.message });
        } finally {
            setIsAwarding(false);
            setIsConfirmingZero(null);
        }
    };


    const visibleStudentUids = getVisibleStudentUids();
    const allVisibleSelected = visibleStudentUids.length > 0 && visibleStudentUids.every(uid => selectedStudents.includes(uid));

    if (isLoading || !teacher || !teacherData) {
        return (
           <div className="flex min-h-screen w-full flex-col">
            <TeacherHeader permissions={teacherData?.permissions}/>
            <main className="flex-1 p-4 md:p-6 lg:p-8">
                <h1 className="text-2xl font-bold mb-4">Your Guild Roster</h1>
                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-6">
                    {Array.from({ length: 8 }).map((_, i) => (
                        <div key={i} className="space-y-2">
                            <Skeleton className="h-48 w-full rounded-xl" />
                            <Skeleton className="h-8 w-3/4" />
                             <Skeleton className="h-6 w-1/2" />
                        </div>
                    ))}
                </div>
            </main>
          </div>
        )
    }


    return (
        <div className="relative min-h-screen w-full">
            <div 
                className="absolute inset-0 -z-10"
                style={{
                    backgroundImage: `url('https://firebasestorage.googleapis.com/v0/b/academy-heroes-mziuf.firebasestorage.app/o/Web%20Backgrounds%2Fenvato-labs-ai-ce8d0a97-c3e6-4724-a068-0252574124c1.jpg?alt=media&token=04749b08-26a8-49b9-83f5-ff45780a6547')`,
                    backgroundSize: 'cover',
                    backgroundPosition: 'center',
                    backgroundAttachment: 'fixed',
                }}
            />
            <div className="relative flex flex-col min-h-screen w-full">
                <TeacherHeader 
                    permissions={teacherData.permissions}
                />
                <main className="flex-1 p-4 md:p-6 lg:p-8">
                    <ImpersonationBanner />
                    <AlertDialog open={showWelcomeDialog} onOpenChange={setShowWelcomeDialog}>
                        <AlertDialogContent className="max-w-2xl">
                            <AlertDialogHeader>
                                <AlertDialogTitle className="text-3xl">Welcome, Guild Leader!</AlertDialogTitle>
                                <AlertDialogDescription asChild>
                                <div className="text-base text-black space-y-4">
                                    <p>Your guild is ready! To get your students started, give them your unique Guild Code and instruct them to follow these steps:</p>
                                    <ol className="list-decimal list-inside space-y-2 pt-2 text-lg">
                                        <li>Go to the main login page.</li>
                                        <li>Click "Forge Your Hero & Join a Guild".</li>
                                        <li>
                                            Enter your Guild Code: 
                                            <strong className="font-mono text-xl bg-primary/10 px-2 py-1 rounded-md mx-1">{teacherData?.classCode}</strong>
                                        </li>
                                        <li>Fill out the rest of the form to create their character.</li>
                                    </ol>
                                    <p>Once they register, you will see their application appear in the "Pending Approvals" dialog on this dashboard.</p>
                                </div>
                                </AlertDialogDescription>
                            </AlertDialogHeader>
                            <AlertDialogFooter>
                                <AlertDialogAction onClick={() => {
                                    handleCloseWelcomeDialogs();
                                    copyClassCode();
                                }}>
                                    <Copy className="mr-2 h-4 w-4" /> Copy Code & Close
                                </AlertDialogAction>
                            </AlertDialogFooter>
                        </AlertDialogContent>
                    </AlertDialog>
                    
                     <AlertDialog open={showBetaWelcomeDialog} onOpenChange={setShowBetaWelcomeDialog}>
                        <AlertDialogContent className="max-w-2xl">
                            <AlertDialogHeader>
                                <AlertDialogTitle className="text-3xl">Welcome to the Beta Test!</AlertDialogTitle>
                                <AlertDialogDescription asChild>
                                <div className="text-base text-black space-y-4">
                                    <p>Thank you for joining the Beta Test for The Academy of Heroes. Your feedback is crucial for improving the platform.</p>
                                    <p>You can report bugs or request features using the buttons in the header. We appreciate your participation!</p>
                                    <p>Your Guild Code is: <strong className="font-mono text-xl bg-primary/10 px-2 py-1 rounded-md mx-1">{teacherData?.classCode}</strong></p>
                                </div>
                                </AlertDialogDescription>
                            </AlertDialogHeader>
                            <AlertDialogFooter>
                                <AlertDialogAction onClick={handleCloseWelcomeDialogs}>Okay!</AlertDialogAction>
                            </AlertDialogFooter>
                        </AlertDialogContent>
                    </AlertDialog>


                    <Dialog open={isApprovalDialogOpen} onOpenChange={setIsApprovalDialogOpen}>
                        <DialogContent className="max-w-2xl">
                            <DialogHeader>
                                <DialogTitle>Pending Guild Applications</DialogTitle>
                                <DialogDescription>
                                    The following heroes have requested to join your guild. Approve or reject their applications.
                                </DialogDescription>
                            </DialogHeader>
                            <div className="py-4 space-y-4 max-h-[60vh] overflow-y-auto">
                                {pendingStudents.length > 0 ? pendingStudents.map(ps => (
                                    <div key={ps.uid} className="flex items-center justify-between p-3 border rounded-lg">
                                        <div>
                                            <p className="font-bold">{ps.characterName}</p>
                                            <p className="text-sm text-muted-foreground">{ps.studentName}</p>
                                        </div>
                                        <div className="flex gap-2">
                                            <Button size="sm" variant="destructive" onClick={() => handleApproval(ps, false)}>
                                                <X className="mr-2 h-4 w-4"/> Reject
                                            </Button>
                                            <Button size="sm" className="bg-green-600 hover:bg-green-700" onClick={() => handleApproval(ps, true)}>
                                                <Check className="mr-2 h-4 w-4"/> Approve
                                            </Button>
                                        </div>
                                    </div>
                                )) : <p className='text-muted-foreground text-center'>No pending approvals.</p>}
                            </div>
                        </DialogContent>
                    </Dialog>
                    
                    <div className="mb-4 bg-white/90 p-4 rounded-lg shadow-md">
                        <h1 className="text-3xl font-bold">{activeGuild?.name || 'Loading...'}</h1>
                        {!isCoTeacher && teacherData?.classCode && (
                            <div className="flex items-center gap-2 mt-2">
                                <p className="text-muted-foreground">Your Guild Code:</p>
                                <span className="font-mono text-lg font-bold bg-primary/10 px-2 py-1 rounded-md">{teacherData.classCode}</span>
                                <Button variant="ghost" size="icon" onClick={copyClassCode}>
                                    <Copy className="h-5 w-5" />
                                </Button>
                            </div>
                        )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2 mb-6">
                        <div className="relative">
                            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-5 w-5 text-muted-foreground" />
                            <Input
                                type="search"
                                placeholder="Search by name or character..."
                                value={searchTerm}
                                onChange={(e) => setSearchTerm(e.target.value)}
                                className="pl-10 text-black border-black"
                            />
                        </div>
                        <Button 
                            onClick={handleSelectAllToggle}
                            disabled={students.length === 0}
                            variant="outline"
                            className="text-black border-black"
                        >
                            {allVisibleSelected ? 'Deselect All' : 'Select All'}
                        </Button>
                        
                        <DropdownMenu>
                            <DropdownMenuTrigger asChild>
                                <Button variant="outline" className="text-black border-black">
                                    <Gamepad2 className="mr-2 h-4 w-4" />
                                    Game Management
                                    <ChevronDown className="ml-2 h-4 w-4" />
                                </Button>
                            </DropdownMenuTrigger>
                            <DropdownMenuContent align="start">
                                {(!isCoTeacher || teacherData?.permissions?.canManageQuests) && (
                                    <DropdownMenuItem onClick={() => router.push('/teacher/quests')}>
                                        <BookOpen className="mr-2 h-4 w-4" />
                                        <span>The Quest Archives</span>
                                    </DropdownMenuItem>
                                )}
                                 {(!isCoTeacher || teacherData?.permissions?.canManageSpecialMissions) && (
                                    <DropdownMenuItem onClick={() => router.push('/teacher/missions')}>
                                        <Star className="mr-2 h-4 w-4" />
                                        <span>Special Missions</span>
                                    </DropdownMenuItem>
                                )}
                                 {(!isCoTeacher || teacherData?.permissions?.canManageRewards) && (
                                    <DropdownMenuItem onClick={() => router.push('/teacher/boons')}>
                                        <Star className="mr-2 h-4 w-4" />
                                        <span>Guild Rewards</span>
                                    </DropdownMenuItem>
                                )}
                                 {(!isCoTeacher || teacherData?.permissions?.canManageBattles) && (
                                    <DropdownMenuItem onClick={() => router.push('/teacher/battles')}>
                                        <Swords className="mr-2 h-4 w-4" />
                                        <span>The Field of Battle</span>
                                    </DropdownMenuItem>
                                )}
                                 {(!isCoTeacher || teacherData?.permissions?.canManageDuels) && (
                                    <DropdownMenuItem onClick={() => router.push('/teacher/duels')}>
                                        <Swords className="mr-2 h-4 w-4" />
                                        <span>The Training Grounds</span>
                                    </DropdownMenuItem>
                                )}
                                <DropdownMenuItem onClick={() => router.push('/teacher/patrols')}>
                                    <Dna className="mr-2 h-4 w-4" />
                                    <span>Manage Patrols</span>
                                </DropdownMenuItem>
                                <DropdownMenuItem onClick={() => router.push('/teacher/battles/summary')}>
                                    <BookHeart className="mr-2 h-4 w-4" />
                                    <span>Battle Archives</span>
                                </DropdownMenuItem>
                                <DropdownMenuItem onClick={() => router.push('/teacher/leaderboard')}>
                                    <Trophy className="mr-2 h-4 w-4" />
                                    <span>View Leaderboard</span>
                                </DropdownMenuItem>
                                {(!isCoTeacher || teacherData?.permissions?.canManageTools) && (
                                    <DropdownMenuItem onClick={() => router.push('/teacher/tools')}>
                                        <Wrench className="mr-2 h-4 w-4" />
                                        <span>The Guild Leader's Toolkit</span>
                                    </DropdownMenuItem>
                                )}
                                 {(!isCoTeacher || teacherData?.permissions?.canAccessGuildHall) && (
                                    <DropdownMenuItem onClick={() => router.push('/teacher/guild-hall')}>
                                        <Briefcase className="mr-2 h-4 w-4" />
                                        <span>The Guild Hall</span>
                                    </DropdownMenuItem>
                                )}
                            </DropdownMenuContent>
                        </DropdownMenu>
                        
                        <DropdownMenu>
                            <DropdownMenuTrigger asChild>
                                <Button variant="outline" className="text-black border-black">
                                    <School className="mr-2 h-4 w-4" />
                                    Classroom
                                    <ChevronDown className="ml-2 h-4 w-4" />
                                </Button>
                            </DropdownMenuTrigger>
                            <DropdownMenuContent align="start">
                                <DropdownMenuItem onClick={() => setIsBroadcastDialogOpenV2(true)}>
                                    <Send className="mr-2 h-4 w-4" />
                                    <span>Instant Broadcast</span>
                                </DropdownMenuItem>
                                <DropdownMenuItem onClick={() => router.push('/teacher/forum')}>
                                    <MessagesSquare className="mr-2 h-4 w-4" />
                                    <span>The Hall of Whispers</span>
                                </DropdownMenuItem>
                                 {(!isCoTeacher || teacherData?.permissions?.canBulkAddStudents) && (
                                    <DropdownMenuItem onClick={() => router.push('/teacher/bulk-add')}>
                                        <Users className="mr-2 h-4 w-4" />
                                        <span>Bulk Add Students</span>
                                    </DropdownMenuItem>
                                )}
                                {(!isCoTeacher || teacherData?.permissions?.canDeleteStudents) && (
                                     <DropdownMenuItem onClick={() => router.push('/teacher/data-management')}>
                                        <UserX className="mr-2 h-4 w-4" />
                                        <span>Retire Heroes</span>
                                    </DropdownMenuItem>
                                )}
                                <DropdownMenuItem onClick={() => router.push('/teacher/rewards')}>
                                    <Gift className="mr-2 h-4 w-4" />
                                    <span>Manage Rewards</span>
                                </DropdownMenuItem>
                                {(!isCoTeacher || teacherData?.permissions?.canManageCompanies) && (
                                    <DropdownMenuItem onClick={() => router.push('/teacher/companies')}>
                                        <Users className="mr-2 h-4 w-4" />
                                        <span>Manage Companies</span>
                                    </DropdownMenuItem>
                                )}
                                <DropdownMenuItem onClick={() => router.push('/teacher/quests/completion')}>
                                    <Check className="mr-2 h-4 w-4" />
                                    <span>Manage Quest Completion</span>
                                </DropdownMenuItem>
                                 <DropdownMenuItem onSelect={handleOpenBulkQuestProgressDialog} disabled={selectedStudents.length === 0}>
                                    <BookOpen className="mr-2 h-4 w-4" />
                                    Set Quest Progress
                                </DropdownMenuItem>
                                <DropdownMenuItem onClick={() => router.push('/teacher/settings/leveling')}>
                                    <BarChart className="mr-2 h-4 w-4" />
                                    <span>Custom Leveling Curve</span>
                                </DropdownMenuItem>
                                <DropdownMenuItem onClick={() => router.push('/teacher/gamelog')}>
                                    <BookOpen className="mr-2 h-4 w-4" />
                                    <span>The Chronicler's Scroll</span>
                                </DropdownMenuItem>
                                <DropdownMenuSeparator />
                                <DropdownMenuItem onSelect={() => setIsConfirmingZero('gold')} disabled={selectedStudents.length === 0} className="text-destructive focus:text-destructive">
                                    <Coins className="mr-2 h-4 w-4"/>
                                    Set Selected Gold to 0
                                </DropdownMenuItem>
                                <DropdownMenuItem onSelect={() => setIsConfirmingZero('xp')} disabled={selectedStudents.length === 0} className="text-destructive focus:text-destructive">
                                    <Star className="mr-2 h-4 w-4"/>
                                    Set Selected XP to 0
                                </DropdownMenuItem>
                                <DropdownMenuSeparator />
                                {(!isCoTeacher || teacherData?.permissions?.canSetDailyReminder) && (
                                    <DropdownMenuItem onClick={() => setIsReminderDialogOpen(true)}>
                                        <Bell className="mr-2 h-4 w-4" />
                                        Set Daily Reminder
                                    </DropdownMenuItem>
                                )}
                                <DropdownMenuItem onSelect={() => setIsBulkMeditationOpen(true)} disabled={selectedStudents.length === 0}>
                                    <Moon className="mr-2 h-4 w-4" />
                                    Send Selected to Meditation
                                </DropdownMenuItem>
                                <DropdownMenuItem onSelect={handleReleaseAll} className="text-green-600 focus:text-green-700">
                                    <UserCheck className="mr-2 h-4 w-4" />
                                    Release All from Meditation
                                </DropdownMenuItem>
                                <DropdownMenuItem onSelect={() => setIsResetAllDailiesConfirmOpen(true)}>
                                    <RefreshCcw className="mr-2 h-4 w-4"/>
                                    Reset All Dailies
                                </DropdownMenuItem>
                                <DropdownMenuSeparator />
                                <DropdownMenuItem onClick={() => handleClearAllBattleStatus(false)} className="text-destructive focus:bg-destructive/10 focus:text-destructive">
                                    <ShieldAlert className="mr-2 h-4 w-4" />
                                    <span>Clear All Battle Statuses</span>
                                </DropdownMenuItem>
                            </DropdownMenuContent>
                        </DropdownMenu>
                        
                        <DropdownMenu>
                            <DropdownMenuTrigger asChild>
                                <Button variant="outline" className="text-black border-black">
                                    <SortAsc className="mr-2 h-4 w-4" /> Sort By
                                </Button>
                            </DropdownMenuTrigger>
                            <DropdownMenuContent>
                                <DropdownMenuRadioGroup value={sortOrder} onValueChange={(value) => setSortOrder(value as SortOrder)}>
                                    <DropdownMenuRadioItem value="studentName">Student Name</DropdownMenuRadioItem>
                                    <DropdownMenuRadioItem value="characterName">Character Name</DropdownMenuRadioItem>
                                    <DropdownMenuRadioItem value="xp">Experience</DropdownMenuRadioItem>
                                    <DropdownMenuRadioItem value="class">Class</DropdownMenuRadioItem>
                                    <DropdownMenuRadioItem value="company">Company</DropdownMenuRadioItem>
                                    <DropdownMenuRadioItem value="inMeditation">In Meditation</DropdownMenuRadioItem>
                                </DropdownMenuRadioGroup>
                            </DropdownMenuContent>
                        </DropdownMenu>

                        <DropdownMenu>
                            <DropdownMenuTrigger asChild>
                                <Button variant="outline" className="text-black border-black">
                                    <Filter className="mr-2 h-4 w-4" /> Filter by Company
                                </Button>
                            </DropdownMenuTrigger>
                            <DropdownMenuContent>
                                <DropdownMenuCheckboxItem
                                    checked={companyFilters.includes('all')}
                                    onSelect={(e) => { e.preventDefault(); handleCompanyFilterChange('all'); }}
                                >
                                    All Companies
                                </DropdownMenuCheckboxItem>
                                <DropdownMenuSeparator />
                                <DropdownMenuCheckboxItem
                                    checked={companyFilters.includes('freelancers')}
                                    onSelect={(e) => { e.preventDefault(); handleCompanyFilterChange('freelancers'); }}
                                >
                                    Freelancers
                                </DropdownMenuCheckboxItem>
                                {companies.map(company => (
                                    <DropdownMenuCheckboxItem
                                        key={company.id}
                                        checked={companyFilters.includes(company.id)}
                                        onSelect={(e) => { e.preventDefault(); handleCompanyFilterChange(company.id); }}
                                    >
                                        {company.name}
                                    </DropdownMenuCheckboxItem>
                                ))}
                            </DropdownMenuContent>
                        </DropdownMenu>
                        
                         <Button variant="outline" className="border border-black" onClick={() => handleOpenMessageCenter()}>
                            <MessageSquare className="mr-2 h-4 w-4" /> Student Messages
                        </Button>
                        
                        {pendingStudents.length > 0 && (
                            <Button variant="secondary" onClick={() => setIsApprovalDialogOpen(true)} className="border-black border">
                                <Bell className="mr-2 h-4 w-4 animate-pulse" />
                                Pending Approvals ({pendingStudents.length})
                            </Button>
                        )}

                        <Dialog open={isRewardsDialogOpen} onOpenChange={setIsRewardsDialogOpen}>
                        <DialogTrigger asChild>
                            <Button disabled={selectedStudents.length === 0} className="bg-green-600 hover:bg-green-700 text-white border-black border">
                                <Star className="mr-2 h-4 w-4" /> Bestow Rewards
                            </Button>
                        </DialogTrigger>
                        <DialogContent className="sm:max-w-md">
                            <DialogHeader>
                            <DialogTitle>Bestow Rewards</DialogTitle>
                            <DialogDescription>
                                Enter a positive value to add or a negative value to remove XP or Gold for all selected students.
                            </DialogDescription>
                            </DialogHeader>
                            <div className="grid gap-4 py-4">
                                <div className="grid grid-cols-4 items-center gap-4">
                                    <Label htmlFor="xp-amount" className="text-right">
                                        XP Amount
                                    </Label>
                                    <Input
                                        id="xp-amount"
                                        type="number"
                                        value={xpAmount}
                                        onChange={(e) => setXpAmount(e.target.value)}
                                        className="col-span-3"
                                        placeholder="e.g., 100 or -50"
                                        disabled={isAwarding}
                                    />
                                </div>
                                <div className="grid grid-cols-4 items-center gap-4">
                                    <Label htmlFor="gold-amount" className="text-right">
                                        Gold Amount
                                    </Label>
                                    <Input
                                        id="gold-amount"
                                        type="number"
                                        value={goldAmount}
                                        onChange={(e) => setGoldAmount(e.target.value)}
                                        className="col-span-3"
                                        placeholder="e.g., 50 or -10"
                                        disabled={isAwarding}
                                    />
                                </div>
                                <div className="space-y-2 col-span-4">
                                    <Label htmlFor="award-reason">
                                        Reason for Award (Optional)
                                    </Label>
                                    <Textarea
                                        id="award-reason"
                                        value={awardReason}
                                        onChange={(e) => setAwardReason(e.target.value)}
                                        placeholder="e.g., For excellent participation in class."
                                        disabled={isAwarding}
                                    />
                                </div>
                            </div>
                            <DialogFooter>
                                <Button onClick={handleAwardRewards} disabled={isAwarding || selectedStudents.length === 0}>
                                    {isAwarding ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
                                    Confirm Award ({selectedStudents.length} selected)
                                </Button>
                            </DialogFooter>
                        </DialogContent>
                        </Dialog>

                        <HpMpDialog
                            isOpen={isHpMpDialogOpen}
                            onOpenChange={setIsHpMpDialogOpen}
                            mode={hpMpDialogMode}
                            selectedStudents={selectedStudents}
                            teacherUid={teacherUidToUse!}
                            onSuccess={() => setSelectedStudents([])}
                        />

                        <DropdownMenu>
                            <DropdownMenuTrigger asChild>
                                <Button disabled={selectedStudents.length === 0} className="bg-red-600 hover:bg-red-700 text-white border-black border">
                                    <HeartPulse className="mr-2 h-4 w-4" /> HP/MP Management
                                </Button>
                            </DropdownMenuTrigger>
                            <DropdownMenuContent>
                                <DropdownMenuItem onSelect={() => { setHpMpDialogMode('restore'); setIsHpMpDialogOpen(true); }}>
                                    Restore HP/MP to Selected
                                </DropdownMenuItem>
                                <DropdownMenuItem onSelect={() => { setHpMpDialogMode('remove'); setIsHpMpDialogOpen(true); }}>
                                    Remove HP/MP from Selected
                                </DropdownMenuItem>
                                <DropdownMenuSeparator />
                                 <DropdownMenuItem onSelect={() => handleRestoreAll('hp')}>
                                    Restore All HP to Max
                                </DropdownMenuItem>
                                <DropdownMenuItem onSelect={() => handleRestoreAll('mp')}>
                                    Restore All MP to Max
                                </DropdownMenuItem>
                            </DropdownMenuContent>
                        </DropdownMenu>
                         <Button variant="outline" className="border border-black" onClick={() => setIsBulkMeditationOpen(true)} disabled={selectedStudents.length === 0}>
                            <Moon className="mr-2 h-4 w-4" /> Send to Meditation
                        </Button>
                        <Button variant="secondary" onClick={handleReleaseAll} disabled={isReleasingAll} className="text-black border-black">
                            {isReleasingAll ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <UserCheck className="mr-2 h-4 w-4" />}
                            Release All
                        </Button>
                        <div className="inline-flex items-center rounded-md border border-black px-2 py-1 text-black bg-background/80">
                            <Switch id="show-hidden" checked={showHidden} onCheckedChange={setShowHidden} />
                            <Label htmlFor="show-hidden" className="flex items-center gap-1 cursor-pointer font-semibold ml-2">
                                {showHidden ? <EyeOff className="w-5 h-5"/> : <Eye className="w-5 h-5"/>}
                            </Label>
                        </div>
                         <div className="inline-flex items-center rounded-md border border-black px-1 py-1 text-black bg-background/80">
                             <Button variant={viewMode === 'card' ? 'secondary' : 'ghost'} size="icon" onClick={() => setViewMode('card')} className="h-8 w-8"><LayoutGrid/></Button>
                             <Button variant={viewMode === 'list' ? 'secondary' : 'ghost'} size="icon" onClick={() => setViewMode('list')} className="h-8 w-8"><Rows/></Button>
                        </div>
                        <Dialog open={isBulkMeditationOpen} onOpenChange={setIsBulkMeditationOpen}>
                            <DialogContent>
                                <DialogHeader>
                                    <DialogTitle>Send {selectedStudents.length} Student(s) to Meditation</DialogTitle>
                                    <DialogDescription>
                                        Enter a message for the selected students to reflect on.
                                    </DialogDescription>
                                </DialogHeader>
                                <div className="py-4 space-y-4">
                                    <Textarea
                                        value={bulkMeditationMessage}
                                        onChange={(e) => setBulkMeditationMessage(e.target.value)}
                                        placeholder="e.g., Reflect on your focus during today's quest."
                                        rows={4}
                                    />
                                    <div className="space-y-2">
                                        <Label htmlFor="meditation-duration">Release After (Minutes, Optional)</Label>
                                        <Input
                                            id="meditation-duration"
                                            type="number"
                                            value={bulkMeditationDuration}
                                            onChange={e => setBulkMeditationDuration(e.target.value)}
                                            placeholder="e.g., 15"
                                        />
                                    </div>
                                </div>
                                <DialogFooter>
                                    <Button variant="outline" onClick={() => setIsBulkMeditationOpen(false)}>Cancel</Button>
                                    <Button onClick={handleBulkMeditation} disabled={isAwarding || !bulkMeditationMessage.trim()}>
                                        {isAwarding ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
                                        Confirm & Send
                                    </Button>
                                </DialogFooter>
                            </DialogContent>
                        </Dialog>
                        <Dialog open={isReminderDialogOpen} onOpenChange={setIsReminderDialogOpen}>
                            <DialogContent>
                                <DialogHeader>
                                    <DialogTitle>Set Daily Reminder</DialogTitle>
                                    <DialogDescription>
                                        This message will pop up for students the first time they log in each day.
                                    </DialogDescription>
                                </DialogHeader>
                                <div className="py-4 space-y-4">
                                    <div className="flex items-center space-x-2">
                                        <Switch id="reminder-active" checked={isReminderActive} onCheckedChange={setIsReminderActive} />
                                        <Label htmlFor="reminder-active">Daily Reminder Active</Label>
                                    </div>
                                    <div className="space-y-2">
                                        <Label htmlFor="reminder-title">Title</Label>
                                        <Input id="reminder-title" value={reminderTitle} onChange={(e) => setReminderTitle(e.target.value)} />
                                    </div>
                                    <div className="space-y-2">
                                        <Label htmlFor="reminder-message">Message</Label>
                                        <Textarea id="reminder-message" value={reminderMessage.replace(/\\n/g, '\n')} onChange={(e) => setReminderMessage(e.target.value)} rows={6} />
                                    </div>
                                </div>
                                <DialogFooter>
                                    <Button variant="outline" onClick={() => setIsReminderDialogOpen(false)}>Cancel</Button>
                                    <Button onClick={handleSaveReminder} disabled={isSavingReminder}>
                                        {isSavingReminder ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />}
                                        Save Settings
                                    </Button>
                                </DialogFooter>
                            </DialogContent>
                        </Dialog>
                        <Dialog open={isRegenDialogOpen} onOpenChange={setIsRegenDialogOpen}>
                            <DialogContent>
                                <DialogHeader>
                                    <DialogTitle>Daily Regeneration</DialogTitle>
                                    <DialogDescription>
                                        This process is now fully automated and will run for all students at 4:00 AM every day.
                                    </DialogDescription>
                                </DialogHeader>
                                <DialogFooter>
                                     <Button onClick={() => setIsRegenDialogOpen(false)}>Okay</Button>
                                </DialogFooter>
                            </DialogContent>
                        </Dialog>
                         <Dialog open={isAssignGuildOpen} onOpenChange={setIsAssignGuildOpen}>
                            <DialogContent>
                                <DialogHeader>
                                    <DialogTitle>Move {studentToAssign?.characterName} to a New Guild</DialogTitle>
                                    <DialogDescription>
                                        Select the destination guild for this student. They will no longer appear in their current guild.
                                    </DialogDescription>
                                </DialogHeader>
                                <div className="py-4">
                                     <Select value={destinationGuildId || ''} onValueChange={setDestinationGuildId}>
                                        <SelectTrigger><SelectValue placeholder="Select a guild..."/></SelectTrigger>
                                        <SelectContent>
                                            {guilds.map(guild => (
                                                <SelectItem key={guild.id} value={guild.id}>{guild.name}</SelectItem>
                                            ))}
                                        </SelectContent>
                                    </Select>
                                </div>
                                <DialogFooter>
                                    <Button variant="outline" onClick={() => setIsAssignGuildOpen(false)}>Cancel</Button>
                                    <Button onClick={handleAssignGuild} disabled={isAssigning || !destinationGuildId}>
                                        {isAssigning && <Loader2 className="mr-2 h-4 w-4 animate-spin"/>}
                                        Confirm Move
                                    </Button>
                                </DialogFooter>
                            </DialogContent>
                        </Dialog>
                    </div>
                    {sortOrder === 'company' && sortedStudents.type === 'grouped' ? (
                        <div className="space-y-6">
                            {sortedStudents.companyOrder.map(companyId => {
                                const company = companies.find(c => c.id === companyId);
                                const members = sortedStudents.data[companyId] || [];
                                return (
                                    <div key={companyId}>
                                        <h2 className="text-2xl font-bold mb-2 flex items-center gap-2 text-white">
                                            <Briefcase /> {company?.name}
                                        </h2>
                                        {viewMode === 'list' ? (
                                            <div className="grid md:grid-cols-2 gap-2">
                                                <StudentListAsRows students={members} selectedStudents={selectedStudents} onSelectStudent={handleToggleStudentSelection} teacherUid={teacherUidToUse!} onSendMessage={handleOpenMessageCenter} hubs={hubs} chapters={chapters} companies={companies} onlineUids={onlineUids} onAssignGuild={handleOpenAssignGuildDialog}/>
                                            </div>
                                        ) : (
                                            <StudentList students={members} selectedStudents={selectedStudents} onSelectStudent={handleToggleStudentSelection} teacherUid={teacherUidToUse!} onSendMessage={handleOpenMessageCenter} hubs={hubs} chapters={chapters} companies={companies} onlineUids={onlineUids} onAssignGuild={handleOpenAssignGuildDialog} />
                                        )}
                                    </div>
                                )
                            })}
                            {sortedStudents.freelancers.length > 0 && (
                                <div>
                                    <h2 className="text-2xl font-bold mb-2 text-white">Freelancers</h2>
                                    {viewMode === 'list' ? (
                                        <div className="grid md:grid-cols-2 gap-2">
                                            <StudentListAsRows students={sortedStudents.freelancers} selectedStudents={selectedStudents} onSelectStudent={handleToggleStudentSelection} teacherUid={teacherUidToUse!} onSendMessage={handleOpenMessageCenter} hubs={hubs} chapters={chapters} companies={companies} onlineUids={onlineUids} onAssignGuild={handleOpenAssignGuildDialog}/>
                                        </div>
                                    ) : (
                                        <StudentList students={sortedStudents.freelancers} selectedStudents={selectedStudents} onSelectStudent={handleToggleStudentSelection} teacherUid={teacherUidToUse!} onSendMessage={handleOpenMessageCenter} hubs={hubs} chapters={chapters} companies={companies} onlineUids={onlineUids} onAssignGuild={handleOpenAssignGuildDialog} />
                                    )}
                                </div>
                            )}
                        </div>
                    ) : sortedStudents.type === 'flat' ? (
                         viewMode === 'list' ? (
                             <div className="grid md:grid-cols-2 gap-2">
                                 <StudentListAsRows students={sortedStudents.data} selectedStudents={selectedStudents} onSelectStudent={handleToggleStudentSelection} teacherUid={teacherUidToUse!} onSendMessage={handleOpenMessageCenter} hubs={guildSpecificHubs} chapters={guildSpecificChapters} companies={companies} onlineUids={onlineUids} onAssignGuild={handleOpenAssignGuildDialog}/>
                            </div>
                         ) : (
                             <StudentList students={sortedStudents.data} selectedStudents={selectedStudents} onSelectStudent={handleToggleStudentSelection} teacherUid={teacherUidToUse!} onSendMessage={handleOpenMessageCenter} hubs={guildSpecificHubs} chapters={guildSpecificChapters} companies={companies} onlineUids={onlineUids} onAssignGuild={handleOpenAssignGuildDialog} />
                         )
                    ) : null}
                </main>
                 <TeacherMessageCenter
                    isOpen={isMessageCenterOpen}
                    onOpenChange={setIsMessageCenterOpen}
                    teacher={teacher}
                    students={students}
                    initialStudent={initialStudentToView}
                    onConversationSelect={setInitialStudentToView}
                />
                 <SetQuestProgressDialog
                    isOpen={isQuestProgressOpen}
                    onOpenChange={setIsQuestProgressOpen}
                    studentsToUpdate={studentsToUpdate}
                    teacherUid={teacherUidToUse!}
                    hubs={guildSpecificHubs}
                    chapters={guildSpecificChapters}
                />
                 <InstantBroadcastDialog
                    isOpen={isBroadcastDialogOpenV2}
                    onOpenChange={setIsBroadcastDialogOpenV2}
                    teacherUid={teacherUidToUse!}
                    companies={companies}
                    activeGuildId={activeGuild?.id || 'primary'}
                />
                 <AlertDialog open={isConfirmingZero !== null} onOpenChange={() => setIsConfirmingZero(null)}>
                    <AlertDialogContent>
                        <AlertDialogHeader>
                            <AlertDialogTitle>Are you absolutely sure?</AlertDialogTitle>
                            <AlertDialogDescription>
                                {isConfirmingZero === 'gold' 
                                ? `This will permanently set the Gold for ${selectedStudents.length} student(s) to 0. This cannot be undone.`
                                : `This will permanently reset all XP and stats to Level 1 for ${selectedStudents.length} student(s). This cannot be undone.`
                                }
                            </AlertDialogDescription>
                        </AlertDialogHeader>
                        <AlertDialogFooter>
                            <AlertDialogCancel>Cancel</AlertDialogCancel>
                            <AlertDialogAction onClick={handleZeroStat} disabled={isAwarding} className="bg-destructive hover:bg-destructive/90">
                                {isAwarding ? <Loader2 className="h-4 w-4 animate-spin"/> : `Yes, Set to 0`}
                            </AlertDialogAction>
                        </AlertDialogFooter>
                    </AlertDialogContent>
                </AlertDialog>
                 <AlertDialog open={isResetAllDailiesConfirmOpen} onOpenChange={setIsResetAllDailiesConfirmOpen}>
                    <AlertDialogContent>
                        <AlertDialogHeader>
                            <AlertDialogTitle>Reset All Daily Activities?</AlertDialogTitle>
                            <AlertDialogDescription>
                                This will reset the daily limits for Chapter Completions, Duels, Patrols, Fortune's Wheel, and Daily Training for ALL students in this guild. This allows them to do these activities again today. Are you sure?
                            </AlertDialogDescription>
                        </AlertDialogHeader>
                        <AlertDialogFooter>
                            <AlertDialogCancel>Cancel</AlertDialogCancel>
                            <AlertDialogAction onClick={handleResetAllDailies} disabled={isResettingAllDailies}>
                                {isResettingAllDailies ? <Loader2 className="mr-2 h-4 w-4 animate-spin"/> : null}
                                Yes, Reset All
                            </AlertDialogAction>
                        </AlertDialogFooter>
                    </AlertDialogContent>
                </AlertDialog>
            </div>
        </div>
      );
}
