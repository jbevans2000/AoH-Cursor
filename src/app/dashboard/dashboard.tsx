

'use client';

import { useState, useEffect } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { doc, onSnapshot, getDoc, updateDoc, serverTimestamp, Timestamp, collection, query, where, getDocs, deleteField } from 'firebase/firestore';
import { auth, db } from '@/lib/firebase';
import type { Student, Company, ClassType, Teacher } from '@/lib/data';
import { DashboardHeader } from '@/components/dashboard/header';
import { DashboardClient } from './dashboard-client';
import { Skeleton } from '@/components/ui/skeleton';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import Image from 'next/image';
import { Button } from '@/components/ui/button';
import { useToast } from '@/hooks/use-toast';
import { MeditationChamber } from '@/components/dashboard/meditation-chamber';
import { calculateHpGain, calculateMpGain } from '@/lib/game-mechanics';
import { InstantBroadcastListener } from '@/components/dashboard/InstantBroadcastListener';
import { Checkbox } from '@/components/ui/checkbox';
import { Label } from '@/components/ui/label';


const isSameDay = (d1: Date, d2: Date) => {
    return d1.getFullYear() === d2.getFullYear() &&
           d1.getMonth() === d2.getMonth() &&
           d1.getDate() === d2.getDate();
}

interface TeacherData {
    levelingTable?: { [level: number]: number };
    dailyRegenPercentage?: number;
    isDailyReminderActive?: boolean;
    dailyReminderTitle?: string;
    dailyReminderMessage?: string;
    dailyReminderId?: string; // New field for unique reminder ID
    worldMapUrl?: string;
}

const levelUpImages: Record<ClassType, string> = {
    Guardian: 'https://firebasestorage.googleapis.com/v0/b/academy-heroes-mziuf.firebasestorage.app/o/Level%20Up%20Images%2FGuardian%20Level%20Up%20(1).jpg?alt=media&token=2446c953-f51a-4d2e-95d5-00330b6aa765',
    Healer: 'https://firebasestorage.googleapis.com/v0/b/academy-heroes-mziuf.firebasestorage.app/o/Level%20Up%20Images%2FHealer%20Level%20up.jpg?alt=media&token=b4bd3813-5f33-4abb-a119-0dee5a074b52',
    Mage: 'https://firebasestorage.googleapis.com/v0/b/academy-heroes-mziuf.firebasestorage.app/o/Level%20Up%20Images%2FMage%20Level%20Up.jpg?alt=media&token=c231c545-339e-49d4-9a24-7c2d83effd24',
    '': '', // Fallback
};


export default function Dashboard() {
  const [student, setStudent] = useState<Student | null>(null);
  const [previousStudentState, setPreviousStudentState] = useState<Student | null>(null);
  const [company, setCompany] = useState<Company | null>(null);
  const [teacherData, setTeacherData] = useState<TeacherData | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [showApprovedDialog, setShowApprovedDialog] = useState(false);
  const [showLevelUpDialog, setShowLevelUpDialog] = useState(false);

  // Daily Reminder State
  const [showReminderDialog, setShowReminderDialog] = useState(false);
  const [dontShowAgain, setDontShowAgain] = useState(false);
  const [reminder, setReminder] = useState<{ id: string, title: string; message: string } | null>(null);

  const router = useRouter();
  const searchParams = useSearchParams();
  const { toast } = useToast();

  useEffect(() => {
    const isApproved = searchParams.get('approved') === 'true';
    if (isApproved) {
        setShowApprovedDialog(true);
    }
  }, [searchParams]);

  useEffect(() => {
    const authUnsubscribe = onAuthStateChanged(auth, async (user) => {
      if (user) {
        const studentMetaRef = doc(db, 'students', user.uid);
        const studentMetaSnap = await getDoc(studentMetaRef);

        if (studentMetaSnap.exists()) {
          const { teacherUid, approved } = studentMetaSnap.data();

          if (user.disabled) {
            router.push('/account-archived');
            return;
          }
          
          if (!approved) {
             router.push('/awaiting-approval');
             return;
          }
          
          const studentRef = doc(db, 'teachers', teacherUid, 'students', user.uid);
          const unsub = onSnapshot(studentRef, async (docSnap) => {
            if (docSnap.exists()) {
              let studentData = { uid: docSnap.id, ...docSnap.data() } as Student;
              
              if (studentData.forceLogout) {
                  await updateDoc(studentRef, { forceLogout: false });
                  await auth.signOut();
                  toast({
                      title: "Session Expired",
                      description: "Your Guild Leader has ended your session. Please log in again.",
                  });
                  return;
              }

              if (studentData.isArchived) {
                router.push('/account-archived');
                return;
              }

              // Handle automatic release from meditation
              if (studentData.isInMeditationChamber && studentData.meditationReleaseAt) {
                  const releaseTime = (studentData.meditationReleaseAt as Timestamp).toDate();
                  if (new Date() >= releaseTime) {
                      // Automatically release the student
                      await updateDoc(studentRef, {
                          isInMeditationChamber: false,
                          meditationMessage: deleteField(),
                          meditationReleaseAt: deleteField(),
                          meditationDuration: deleteField(),
                      });
                      // studentData will be updated by the onSnapshot listener,
                      // so we don't need to setStudent here. The component will re-render.
                      return; // Exit this snapshot handler to wait for the next one
                  }
              }
              
              const teacherRef = doc(db, 'teachers', teacherUid);
              const teacherSnap = await getDoc(teacherRef);
              const fetchedTeacherData = teacherSnap.exists() ? (teacherSnap.data() as TeacherData) : null;
              setTeacherData(fetchedTeacherData);

              if (studentData.companyId) {
                const companyRef = doc(db, 'teachers', teacherUid, 'companies', studentData.companyId);
                const companySnap = await getDoc(companyRef);
                if (companySnap.exists()) {
                    setCompany(companySnap.data() as Company);
                } else {
                    setCompany(null);
                }
              } else {
                  setCompany(null);
              }
              
              const today = new Date();
              let updates: Partial<Student> = {};
              let performedRegen = false;

              // --- DAILY REGENERATION LOGIC ---
              const lastRegenDate = studentData.lastDailyRegen?.toDate();
              if (!lastRegenDate || !isSameDay(today, lastRegenDate)) {
                  const regenPercent = (fetchedTeacherData?.dailyRegenPercentage || 0) / 100;

                  if (regenPercent > 0) {
                      const hpRegen = Math.ceil(studentData.maxHp * regenPercent);
                      const mpRegen = Math.ceil(studentData.maxMp * regenPercent);
                      
                      const newHp = Math.min(studentData.maxHp, studentData.hp + hpRegen);
                      const newMp = Math.min(studentData.maxMp, studentData.mp + mpRegen);

                      if (newHp !== studentData.hp || newMp !== studentData.mp) {
                        updates.hp = newHp;
                        updates.mp = newMp;
                      }
                  }
                  
                  updates.lastDailyRegen = serverTimestamp();
                  performedRegen = true;
              }
              
              if (performedRegen && Object.keys(updates).length > 1) { // more than just timestamp
                  await updateDoc(studentRef, updates);
                  // The onSnapshot listener will pick up this change and update the state.
              } else {
                 setPreviousStudentState(student);
                 setStudent(studentData);
              }
              // --- END REGENERATION LOGIC ---
              
              // --- DAILY REMINDER LOGIC ---
              const dismissedReminders = JSON.parse(localStorage.getItem('dismissedReminders') || '[]');
              if (fetchedTeacherData?.isDailyReminderActive && fetchedTeacherData.dailyReminderId && !dismissedReminders.includes(fetchedTeacherData.dailyReminderId)) {
                  const title = fetchedTeacherData.dailyReminderTitle || "A Hero's Duty Awaits!";
                  const message = fetchedTeacherData.dailyReminderMessage || "A new day dawns! Your legend will not write itself. Embark on a chapter from the World Map to continue your training.";
                  setReminder({ id: fetchedTeacherData.dailyReminderId, title, message });
                  setShowReminderDialog(true);
              }
              // --- END REMINDER LOGIC ---
              setIsLoading(false); // Data is loaded or initial logic is complete
            } else {
              await auth.signOut();
              router.push('/');
            }
          }, (error) => {
             console.error("Error listening to student document:", error);
             router.push('/');
          });
          
          return () => unsub();
        } else {
          await auth.signOut();
          router.push('/');
        }
      } else {
        router.push('/');
      }
    });

    return () => authUnsubscribe();
  }, [router, toast]);
  
  // Effect to specifically check for level-up
  useEffect(() => {
    if (student && student.unseenLevelUp) {
      setShowLevelUpDialog(true);
    }
  }, [student]);

  const handleCloseApprovedDialog = async () => {
    setShowApprovedDialog(false);
    if (student) {
      const studentMetaRef = doc(db, 'students', student.uid);
      const metaSnap = await getDoc(studentMetaRef);
      if (metaSnap.exists()) {
        const studentRef = doc(db, 'teachers', metaSnap.data().teacherUid, 'students', student.uid);
        await updateDoc(studentRef, { isNewlyApproved: false });
      }
    }
    router.replace('/dashboard', { scroll: false });
  };
  
  const handleCloseReminderDialog = () => {
    if (dontShowAgain && reminder) {
        const dismissed = JSON.parse(localStorage.getItem('dismissedReminders') || '[]');
        if (!dismissed.includes(reminder.id)) {
            localStorage.setItem('dismissedReminders', JSON.stringify([...dismissed, reminder.id]));
        }
    }
    setShowReminderDialog(false);
    setDontShowAgain(false); // Reset checkbox for next time
  };

  const handleCloseLevelUpDialog = async () => {
    setShowLevelUpDialog(false);
    if (student) {
      const studentRef = doc(db, 'teachers', student.teacherUid, 'students', student.uid);
      await updateDoc(studentRef, { unseenLevelUp: false });
    }
  }
  
  const approvedClassName = searchParams.get('className');
  const backgroundUrl = company?.backgroundUrl || teacherData?.worldMapUrl || 'https://firebasestorage.googleapis.com/v0/b/academy-heroes-mziuf.firebasestorage.app/o/Web%20Backgrounds%2FChatGPT%20Image%20Sep%2027%2C%202025%2C%2009_44_04%20AM.png?alt=media&token=0920ef19-d5d9-43b1-bab7-5ab134373ed3';

  if (isLoading || !student || !teacherData) {
    return (
        <div className="flex min-h-screen w-full flex-col">
            <DashboardHeader />
            <main className="flex-1 p-4 md:p-6 lg:p-8">
                 <div className="mx-auto max-w-4xl space-y-6">
                    <Skeleton className="h-[450px] w-full rounded-xl" />
                    <Skeleton className="h-48 w-full rounded-xl" />
                </div>
            </main>
        </div>
    );
  }
  
  if (student.isInMeditationChamber) {
    return (
        <MeditationChamber student={student} teacherUid={student.teacherUid} />
    );
  }

  return (
    <div 
        className="flex min-h-screen w-full flex-col bg-center bg-no-repeat"
        style={{ 
            backgroundImage: backgroundUrl ? `url('${backgroundUrl}')` : 'none',
            backgroundColor: backgroundUrl ? '' : 'hsl(var(--background))',
            backgroundSize: '60%',
        }}
    >
      <AlertDialog open={showApprovedDialog} onOpenChange={setShowApprovedDialog}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle className="text-2xl">Congratulations, Hero!</AlertDialogTitle>
            <AlertDialogDescription className="text-base text-foreground">
              You have been approved to join the {approvedClassName || 'guild'}! Your adventure begins now.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogAction onClick={handleCloseApprovedDialog}>Begin Your Quest</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={showLevelUpDialog} onOpenChange={setShowLevelUpDialog}>
        <AlertDialogContent className="p-0 border-0 max-w-lg overflow-hidden">
            <div className="relative aspect-[3/4]">
                 <Image src={levelUpImages[student.class] || levelUpImages['']} alt="Level Up!" fill className="object-cover" />
                 <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/30 to-transparent p-6 flex flex-col justify-end text-white">
                    <h2 className="text-4xl font-headline text-shadow-lg">LEVEL UP!</h2>
                     <p className="text-xl mt-1 text-shadow-lg">Congratulations {student.characterName}, you have achieved Level {student.level}!</p>
                     {previousStudentState && (
                        <div className="mt-4 text-base space-y-1">
                            <p>Max HP: <span className="font-bold">{previousStudentState.maxHp} &rarr; {student.maxHp} (+{student.maxHp - previousStudentState.maxHp})</span></p>
                            <p>Max MP: <span className="font-bold">{previousStudentState.maxMp} &rarr; {student.maxMp} (+{student.maxMp - previousStudentState.maxMp})</span></p>
                        </div>
                    )}
                 </div>
            </div>
            <AlertDialogFooter className="p-4 bg-background">
                <AlertDialogAction onClick={handleCloseLevelUpDialog}>Continue Your Adventure!</AlertDialogAction>
            </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={showReminderDialog} onOpenChange={setShowReminderDialog}>
        <AlertDialogContent>
            <AlertDialogHeader>
                <AlertDialogTitle className="text-2xl">{reminder?.title}</AlertDialogTitle>
                <AlertDialogDescription className="text-base text-foreground whitespace-pre-wrap">
                  {reminder?.message}
                </AlertDialogDescription>
            </AlertDialogHeader>
            <div className="flex items-center space-x-2">
                <Checkbox id="dont-show-again" checked={dontShowAgain} onCheckedChange={(checked) => setDontShowAgain(!!checked)} />
                <Label htmlFor="dont-show-again">Don't show this message again</Label>
            </div>
            <AlertDialogFooter>
                <AlertDialogAction onClick={handleCloseReminderDialog}>Got it!</AlertDialogAction>
            </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <InstantBroadcastListener student={student} />
      <DashboardHeader characterName={student.characterName}/>
      <main className="flex-1 bg-background/50 backdrop-blur-sm">
        <DashboardClient student={student} />
      </main>
    </div>
  );
}
