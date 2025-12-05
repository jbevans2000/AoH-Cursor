
'use client';

import { useState, useEffect, useRef } from 'react';
import { useRouter } from 'next/navigation';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import type { Student, Company, QuestHub, Chapter } from '@/lib/data';
import { Star, Coins, User, Sword, Trophy, Heart, Zap, Loader2, Edit, Settings, Briefcase, MessageSquare, BookOpen, ShieldCheck, Moon, UserCheck, LogOut, AlertCircle, Check, KeyRound, FileText, Eye, EyeOff } from 'lucide-react';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import {
  Dialog,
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
} from "@/components/ui/alert-dialog";
import { Checkbox } from '@/components/ui/checkbox';
import { cn } from '@/lib/utils';
import { Tooltip, TooltipContent, TooltipProvider } from '../ui/tooltip';
import { TeacherNotesDialog } from './teacher-notes-dialog';
import { toggleStudentVisibility, setMeditationStatus, forceStudentLogout, addShadowMark, removeShadowMark, resetStudentPassword } from '@/ai/flows/manage-student';
import { useToast } from '@/hooks/use-toast';
import { SetQuestProgressDialog } from './set-quest-progress-dialog';
import { impersonateStudent } from '@/ai/flows/impersonate-student';
import { signInWithCustomToken } from 'firebase/auth';
import { auth } from '@/lib/firebase';
import { Progress } from '../ui/progress';


interface StudentBarProps {
  student: Student;
  isSelected: boolean;
  onSelect: () => void;
  teacherUid: string;
  onSendMessage: (student: Student) => void;
  hubs: QuestHub[];
  chapters: Chapter[];
  companies: Company[];
  isOnline: boolean;
}

export function StudentBar({ student, isSelected, onSelect, teacherUid, onSendMessage, hubs, chapters, companies, isOnline }: StudentBarProps) {
  const router = useRouter();
  const { toast } = useToast();
  const [isNotesOpen, setIsNotesOpen] = useState(false);
  const [isQuestProgressOpen, setIsQuestProgressOpen] = useState(false);
  const [isMeditationDialogOpen, setIsMeditationDialogOpen] = useState(false);
  const [isPasswordDialogOpen, setIsPasswordDialogOpen] = useState(false);
  const [isImpersonateConfirmOpen, setIsImpersonateConfirmOpen] = useState(false);
  const [isImpersonating, setIsImpersonating] = useState(false);
  const [isMarking, setIsMarking] = useState<'add' | 'remove' | null>(null);

  const company = companies.find(c => c.id === student.companyId);
  const hpPercentage = (student.hp / student.maxHp) * 100;
  const mpPercentage = (student.mp / student.maxMp) * 100;

  const handleToggleVisibility = async (e: React.MouseEvent) => {
    e.stopPropagation();
    try {
      await toggleStudentVisibility({
        teacherUid,
        studentUid: student.uid,
        isHidden: !student.isHidden,
      });
    } catch (error: any) {
      toast({ variant: 'destructive', title: 'Error', description: error.message });
    }
  };
  
    const handleReleaseFromMeditation = async () => {
        try {
            const result = await setMeditationStatus({
                teacherUid,
                studentUid: student.uid,
                isInMeditation: false,
            });
            if (result.success) {
                toast({ title: 'Released', description: `${student.characterName} has been released from the Meditation Chamber.` });
            } else {
                throw new Error(result.error);
            }
        } catch (error: any) {
            toast({ variant: 'destructive', title: 'Error', description: error.message });
        }
    };
    
    const handleForceLogout = async () => {
        try {
            const result = await forceStudentLogout({
                teacherUid,
                studentUid: student.uid,
            });
            if (result.success) {
                toast({ title: 'Logout Signal Sent', description: `${student.characterName} will be logged out on their next action.` });
            } else {
                throw new Error(result.error);
            }
        } catch (error: any) {
            toast({ variant: 'destructive', title: 'Error', description: error.message });
        }
    };

    const handleMark = async (type: 'add' | 'remove') => {
        setIsMarking(type);
        try {
            const result = type === 'add'
                ? await addShadowMark({ teacherUid, studentUid: student.uid })
                : await removeShadowMark({ teacherUid, studentUid: student.uid });
            if (!result.success) {
                throw new Error(result.error);
            }
        } catch (error: any) {
            toast({ variant: 'destructive', title: 'Error', description: error.message });
        } finally {
            setIsMarking(null);
        }
    }
    
    const handleImpersonate = async () => {
        if (!auth.currentUser) return;
        setIsImpersonating(true);
        try {
            const result = await impersonateStudent(student.uid, auth.currentUser.uid);
            if (!result.success || !result.customToken) {
                throw new Error(result.error || "Failed to get impersonation token.");
            }
            
            await signInWithCustomToken(auth, result.customToken);
            
            router.push('/dashboard');
        } catch (error: any) {
            console.error(error);
            toast({ variant: 'destructive', title: 'Impersonation Failed', description: error.message });
            setIsImpersonating(false);
        }
    };

  return (
    <>
      <TeacherNotesDialog
        isOpen={isNotesOpen}
        onOpenChange={setIsNotesOpen}
        student={student}
        teacherUid={teacherUid}
      />
      <SetQuestProgressDialog
        isOpen={isQuestProgressOpen}
        onOpenChange={setIsQuestProgressOpen}
        studentsToUpdate={[student]}
        teacherUid={teacherUid}
        hubs={hubs}
        chapters={chapters}
      />
      <AlertDialog open={isImpersonateConfirmOpen} onOpenChange={setIsImpersonateConfirmOpen}>
        <AlertDialogContent>
            <AlertDialogHeader>
                <AlertDialogTitle>Impersonate {student.characterName}?</AlertDialogTitle>
                <AlertDialogDescription>
                    You will be temporarily logged in as this student with full access to their account. You will need to log back in as a teacher when you are finished.
                </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
                <AlertDialogCancel>Cancel</AlertDialogCancel>
                <AlertDialogAction onClick={handleImpersonate}>
                    {isImpersonating ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
                    Yes, Impersonate
                </AlertDialogAction>
            </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      <Dialog>
      <TooltipProvider>
        <Card className={cn("flex items-center p-2 transition-all duration-300", isSelected ? "ring-2 ring-primary" : "hover:bg-muted")}>
        <div className="flex items-center gap-2 flex-grow">
          <Checkbox checked={isSelected} onCheckedChange={onSelect} className="h-5 w-5" />
          <div className="flex-grow grid grid-cols-12 gap-x-2 items-center">
            <div className="col-span-3">
              <p className="font-bold truncate">{student.characterName}</p>
              <p className="text-xs text-muted-foreground truncate">{student.studentName}</p>
            </div>
            <p className="col-span-1 text-sm font-semibold flex items-center gap-1"><Trophy className="h-4 w-4 text-orange-400" /> {student.level}</p>
            <p className="col-span-2 text-sm flex items-center gap-1"><Star className="h-4 w-4 text-yellow-400" /> {student.xp.toLocaleString()}</p>
            <p className="col-span-2 text-sm flex items-center gap-1"><Coins className="h-4 w-4 text-amber-500" /> {student.gold.toLocaleString()}</p>
            <div className="col-span-2 flex flex-col gap-1 text-xs">
              <div className="flex items-center gap-1"><Heart className="h-3 w-3 text-red-500" /> <Progress value={hpPercentage} className="h-1.5 w-16" /> {student.hp}/{student.maxHp}</div>
              <div className="flex items-center gap-1"><Zap className="h-3 w-3 text-blue-500" /> <Progress value={mpPercentage} className="h-1.5 w-16" /> {student.mp}/{student.maxMp}</div>
            </div>
            <div className="col-span-2 flex items-center gap-1 text-sm">
                <Briefcase className="h-4 w-4"/>
                <span className="truncate">{company?.name || 'Freelancer'}</span>
            </div>
          </div>
        </div>
        <div className="flex items-center gap-1">
          <Button size="icon" variant="ghost" onClick={() => onSendMessage(student)} className={cn("relative", student.hasUnreadMessages && "text-red-500")}>
            <MessageSquare className="h-5 w-5" />
             {student.hasUnreadMessages && <span className="absolute top-1.5 right-1.5 flex h-2 w-2 rounded-full bg-red-600" />}
          </Button>
          <Button size="icon" variant="ghost" onClick={() => setIsImpersonateConfirmOpen(true)}>
            <UserCheck className="h-5 w-5" />
          </Button>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
                <Button size="icon" variant="ghost"><Settings className="h-5 w-5" /></Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
                <DropdownMenuItem onSelect={() => setIsNotesOpen(true)}><FileText className="mr-2 h-4 w-4"/> View/Edit Notes</DropdownMenuItem>
                <DropdownMenuItem onSelect={() => setIsQuestProgressOpen(true)}><BookOpen className="mr-2 h-4 w-4" /> Set Quest Progress</DropdownMenuItem>
                 <DropdownMenuItem onSelect={() => setIsPasswordDialogOpen(true)}><KeyRound className="mr-2 h-4 w-4" /> Reset Password</DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem onSelect={() => handleMark('add')} disabled={isMarking === 'add' || (student.shadowMarks || 0) >= 3}>
                    {isMarking === 'add' ? <Loader2 className="mr-2 h-4 w-4 animate-spin"/> : <AlertCircle className="mr-2 h-4 w-4"/>}
                    Add Shadow Mark
                </DropdownMenuItem>
                <DropdownMenuItem onSelect={() => handleMark('remove')} disabled={isMarking === 'remove' || (student.shadowMarks || 0) <= 0} className="text-green-600 focus:text-green-700">
                           {isMarking === 'remove' ? <Loader2 className="mr-2 h-4 w-4 animate-spin"/> : <Check className="mr-2 h-4 w-4"/>}
                           Remove Shadow Mark
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                {student.isInMeditationChamber ? (
                     <DropdownMenuItem onSelect={handleReleaseFromMeditation} className="text-green-600 focus:text-green-700">
                        <UserCheck className="mr-2 h-4 w-4"/> Release from Meditation
                    </DropdownMenuItem>
                ) : (
                     <DropdownMenuItem onSelect={() => setIsMeditationDialogOpen(true)}>
                        <Moon className="mr-2 h-4 w-4"/> Send to Meditation Chamber
                    </DropdownMenuItem>
                )}
                <DropdownMenuItem onClick={handleToggleVisibility}>
                    {student.isHidden ? <Eye className="mr-2 h-4 w-4"/> : <EyeOff className="mr-2 h-4 w-4" />}
                    {student.isHidden ? 'Unhide Student' : 'Hide Student'}
                </DropdownMenuItem>
                 <DropdownMenuItem onSelect={handleForceLogout} className="text-destructive focus:text-destructive">
                    <LogOut className="mr-2 h-4 w-4"/> Force Student Logout
                </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </Card>
      </TooltipProvider>
      </Dialog>
    </>
  );
}
