
"use client";

import { useState, useEffect, useRef, useCallback } from "react";
import type { Student } from "@/lib/data";
import { outOfCombatPowers, type OutOfCombatPower } from "@/lib/out-of-combat-powers";
import { StatsCard } from "@/components/dashboard/stats-card";
import { AvatarDisplay } from "@/components/dashboard/avatar-display";
import { Button } from "@/components/ui/button";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  User,
  Map,
  Swords,
  Sparkles,
  BookHeart,
  Gem,
  Package,
  Hammer,
  Briefcase,
  Loader2,
  Trophy,
  ScrollText,
  BookOpen,
  Flame,
  Star,
  Dices,
  Dna,
  Footprints,
} from "lucide-react";
import { doc, updateDoc, collection, query, where, getDocs, onSnapshot, getDoc } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import { useToast } from '@/hooks/use-toast';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { CompanyDisplay } from "@/components/dashboard/company-display";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import { ChallengeDialog } from '@/components/dashboard/challenge-dialog';
import { getDuelSettings, type DuelSettings } from '@/lib/duel-settings-client';
import { getPatrolSettings, type PatrolSettings } from '@/ai/flows/manage-patrols';
import { Alert, AlertTitle, AlertDescription } from '@/components/ui/alert';
import { AvatarLogDialog } from '@/components/dashboard/avatar-log-dialog';
import { xpForLevel as defaultXpTable } from "@/lib/game-mechanics";
import { OutOfCombatPowerDialog } from '@/components/dashboard/out-of-combat-power-dialog';
import Image from "next/image";
import { ImpersonationBanner } from "@/components/dashboard/impersonation-banner";

interface DashboardClientProps {
  student: Student;
  isTeacherPreview?: boolean;
}

export function DashboardClient({ student, isTeacherPreview = false }: DashboardClientProps) {
  const router = useRouter();
  const { toast } = useToast();

  const [isCompanyDialogOpen, setIsCompanyDialogOpen] = useState(false);
  const [isFreelancerAlertOpen, setIsFreelancerAlertOpen] = useState(false);
  const [companyMembers, setCompanyMembers] = useState<Student[]>([]);
  const [isLoadingCompany, setIsLoadingCompany] = useState(false);
  const [isChallengeDialogOpen, setIsChallengeDialogOpen] = useState(false);
  const [activeDuelRequest, setActiveDuelRequest] = useState<any>(null);
  const [isAvatarLogOpen, setIsAvatarLogOpen] = useState(false);
  const [duelSettings, setDuelSettings] = useState<DuelSettings | null>(null);
  const [patrolSettings, setPatrolSettings] = useState<PatrolSettings | null>(null);
  const [levelingTable, setLevelingTable] = useState(defaultXpTable);
  const [isPowerDialogOpen, setIsPowerDialogOpen] = useState(false);
  const [powerToCast, setPowerToCast] = useState<OutOfCombatPower | null>(null);

  // --- Duel request audio integration (Section 2) ---
  const audioRef = useRef<HTMLAudioElement>(null);
  const [hasInteracted, setHasInteracted] = useState(false);

  // Called on the first user interaction to unlock audio autoplay restrictions.
  const handleFirstInteraction = () => {
    if (hasInteracted || !audioRef.current) return;
    audioRef.current
      .play()
      .then(() => {
        audioRef.current?.pause();
        if (audioRef.current) audioRef.current.currentTime = 0;
        setHasInteracted(true);
      })
      .catch(() => {
        // Ignore — user interaction policies vary, but we tried.
        setHasInteracted(true);
      });
  };
  // --- End audio integration ---

  useEffect(() => {
    const fetchTeacherSettings = async () => {
      if (!student.teacherUid) return;
      const teacherRef = doc(db, "teachers", student.teacherUid);
      const teacherSnap = await getDoc(teacherRef);
      if (teacherSnap.exists()) {
        const data = teacherSnap.data();
        if (data.levelingTable && Object.keys(data.levelingTable).length > 0) {
          setLevelingTable(data.levelingTable);
        }
      }
    };
    fetchTeacherSettings();
  }, [student.teacherUid]);

  useEffect(() => {
    // Check for the ready_for_battle URL parameter on page load
    const params = new URLSearchParams(window.location.search);
    if (params.get("ready_for_battle") === "true") {
      // Clear the parameter from the URL
      const newUrl = window.location.pathname;
      window.history.replaceState({}, document.title, newUrl);

      // Now proceed to the battle
      const enterBattle = async () => {
        if (!student.teacherUid) {
          toast({ variant: "destructive", title: "Error", description: "Cannot find your teacher's guild." });
          return;
        }
        const studentRef = doc(db, "teachers", student.teacherUid, "students", student.uid);
        await updateDoc(studentRef, { inBattle: true });
        router.push("/battle/live");
      };
      enterBattle();
    }
  }, [student, router, toast]);

  useEffect(() => {
    if (!student.teacherUid || isTeacherPreview) return;

    // Fetch settings
    getDuelSettings(student.teacherUid).then(setDuelSettings);
    getPatrolSettings(student.teacherUid).then(setPatrolSettings);

    const duelsRef = collection(db, "teachers", student.teacherUid, "duels");
    const q = query(duelsRef, where("opponentUid", "==", student.uid), where("status", "==", "pending"));

    // Track transition so we only start the sound when a request first appears.
    let hadRequest = false;

    const unsubscribe = onSnapshot(q, (snapshot) => {
      if (!snapshot.empty) {
        const duelDoc = snapshot.docs[0];
        setActiveDuelRequest({ id: duelDoc.id, ...duelDoc.data() });

        // Play sound when a NEW request comes in (null -> present)
        if (!hadRequest) {
          hadRequest = true;
          if (hasInteracted) {
            audioRef.current?.play().catch((e) => console.error("Audio play failed:", e));
          }
        }
      } else {
        setActiveDuelRequest(null);

        if (hadRequest) {
          hadRequest = false;
        }

        // Stop sound when the request is gone
        if (audioRef.current) {
          audioRef.current.pause();
          audioRef.current.currentTime = 0;
        }
      }
    });

    return () => unsubscribe();
  }, [student.uid, student.teacherUid, isTeacherPreview, hasInteracted]);

  const handleReadyForBattle = async () => {
    // Instead of navigating directly, set a URL parameter and reload the page.
    const currentUrl = new URL(window.location.href);
    currentUrl.searchParams.set("ready_for_battle", "true");
    window.location.href = currentUrl.toString();
  };

  const handleDailyTrainingClick = () => {
    if (duelSettings?.isDailyTrainingEnabled ?? true) {
      router.push("/dashboard/training");
    } else {
      toast({
        title: "Training Paused",
        description: "The Guild Leader has currently paused Daily Training. Check back later!",
      });
    }
  };
  
  const handlePatrolsClick = () => {
    if (patrolSettings?.isPatrolsEnabled ?? true) {
      router.push("/dashboard/patrols");
    } else {
      toast({
        title: "Patrols Paused",
        description: "The Guild Leader has currently paused Patrols. Check back later!",
      });
    }
  };


  const handleCheckCompany = async () => {
    if (!student.companyId || !student.teacherUid) {
      setIsFreelancerAlertOpen(true);
      return;
    }
    setIsLoadingCompany(true);
    try {
      const q = query(collection(db, "teachers", student.teacherUid, "students"), where("companyId", "==", student.companyId));
      const querySnapshot = await getDocs(q);
      const members = querySnapshot.docs.map((docSnap) => ({ uid: docSnap.id, ...docSnap.data() } as Student));
      setCompanyMembers(members);
      setIsCompanyDialogOpen(true);
    } catch (error) {
      console.error("Error fetching company members:", error);
      toast({ variant: "destructive", title: "Error", description: "Could not fetch company data." });
    } finally {
      setIsLoadingCompany(false);
    }
  };

  const handleDuelRequestResponse = async (accept: boolean) => {
    if (!activeDuelRequest || !student.teacherUid) return;

    if (accept) {
      // Fetch the latest student data before performing checks
      const studentRef = doc(db, "teachers", student.teacherUid, "students", student.uid);
      const studentSnap = await getDoc(studentRef);
      if (!studentSnap.exists()) {
        toast({ variant: "destructive", title: "Error", description: "Could not find your student data." });
        return;
      }
      const freshStudentData = studentSnap.data() as Student;

      if (duelSettings) {
        const duelsCompletedToday = freshStudentData.dailyDuelCount || 0;

        if (duelSettings.isDailyLimitEnabled && duelsCompletedToday >= (duelSettings.dailyDuelLimit || 999)) {
          toast({
            variant: "destructive",
            title: "Daily Limit Reached",
            description: `You have already completed your daily limit of ${duelSettings.dailyDuelLimit} duels.`,
          });
          accept = false; // Force decline
        }

        if (accept && activeDuelRequest.cost > 0 && freshStudentData.gold < activeDuelRequest.cost) {
          toast({
            variant: "destructive",
            title: "Not Enough Gold!",
            description: `You need ${activeDuelRequest.cost} Gold to accept this duel.`,
          });
          accept = false; // Force decline
        }
      }
    }

    const duelRef = doc(db, "teachers", student.teacherUid, "duels", activeDuelRequest.id);
    if (accept) {
      await updateDoc(duelRef, { status: "active" });
      router.push(`/duel/${activeDuelRequest.id}`);
    } else {
      await updateDoc(duelRef, { status: "declined" });
    }
    setActiveDuelRequest(null);

    // Stop sound once the dialog is handled
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.currentTime = 0;
    }
  };

  const teacherPreviewQuery = `?teacherPreview=true&studentUid=${student.uid}`;

  const isTrainingDone = !!student.lastDailyTraining;
  
  const duelsCompletedToday = student.dailyDuelCount || 0;
  const duelLimit = duelSettings?.dailyDuelLimit || 999;
  const isDuelLimitReached = (duelSettings?.isDailyLimitEnabled ?? true) && duelsCompletedToday >= duelLimit;


  const handleOpenPowerDialog = (powerName: string) => {
    const allPowers = Object.values(outOfCombatPowers).flat();
    const power = allPowers.find((p) => p.name === powerName);
    if (power) {
      setPowerToCast(power);
      setIsPowerDialogOpen(true);
    }
  };

  const magePowers = outOfCombatPowers["Mage"] || [];
  const healerPowers = outOfCombatPowers["Healer"] || [];
  const guardianPowers = outOfCombatPowers["Guardian"] || [];

  return (
    <TooltipProvider>
      {/* Hidden audio element for duel request fanfare */}
      <audio
        ref={audioRef}
        src="https://firebasestorage.googleapis.com/v0/b/academy-heroes-mziuf.firebasestorage.app/o/Sound%20FX%2FFanfare.wav?alt=media&token=2b5c7663-8c32-4ee1-849f-9d253ce88724"
        loop
        preload="auto"
      />

      <AlertDialog open={isFreelancerAlertOpen} onOpenChange={setIsFreelancerAlertOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>You are a Freelance Hero!</AlertDialogTitle>
            <AlertDialogDescription>
              You are not currently a member of a company. Check with your Guild Leader to add you to the Company Register if you need to join a Company!
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogAction>Okay</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={!!activeDuelRequest} onOpenChange={(isOpen) => !isOpen && setActiveDuelRequest(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>A Challenger Appears!</AlertDialogTitle>
            <AlertDialogDescription>
              {activeDuelRequest?.challengerName} has challenged you to a friendly duel!
              {activeDuelRequest?.cost > 0 && <strong> The entry fee is {activeDuelRequest.cost} Gold.</strong>}
              <br />
              Do you accept?
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel onClick={() => handleDuelRequestResponse(false)}>Decline</AlertDialogCancel>
            <AlertDialogAction onClick={() => handleDuelRequestResponse(true)}>Accept</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <CompanyDisplay isOpen={isCompanyDialogOpen} onOpenChange={setIsCompanyDialogOpen} members={companyMembers} />

      <ChallengeDialog isOpen={isChallengeDialogOpen} onOpenChange={setIsChallengeDialogOpen} student={student} />

      <AvatarLogDialog isOpen={isAvatarLogOpen} onOpenChange={setIsAvatarLogOpen} student={student} />

      <OutOfCombatPowerDialog
        isOpen={isPowerDialogOpen}
        onOpenChange={setIsPowerDialogOpen}
        student={student}
        powerToCast={powerToCast}
      />

      <ImpersonationBanner />

      {/* Attach first-interaction handlers here to unlock audio */}
      <div className="p-4 md:p-6 lg:p-8" onPointerDown={handleFirstInteraction} onKeyDown={handleFirstInteraction} tabIndex={-1}>
        <div className="mx-auto max-w-4xl space-y-6">
          {isTeacherPreview && (
            <Alert variant="default" className="bg-yellow-100 dark:bg-yellow-900/50 border-yellow-500">
              <User className="h-4 w-4" />
              <AlertTitle>Teacher Preview Mode</AlertTitle>
              <AlertDescription>
                You are viewing this dashboard as {student.characterName}. Any actions you take, such as purchasing items from The Vault, will be performed on their behalf.
              </AlertDescription>
            </Alert>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 gap-8 items-center">
            <AvatarDisplay student={student} />

            <div className="grid grid-cols-2 gap-4">
              <Link href="/dashboard/map" passHref className="col-span-2">
                <Button size="lg" className="w-full py-8 text-lg">
                  <div className="flex items-center justify-center">
                    <Map className="mr-4 h-8 w-8" />
                    <span>Embark on Your Quest</span>
                  </div>
                </Button>
              </Link>
                <Tooltip>
                    <TooltipTrigger asChild>
                         <div tabIndex={0} className={`col-span-2 ${isTrainingDone ? 'cursor-not-allowed' : ''}`}>
                             <Button
                                size="lg"
                                className="w-full py-8 text-lg justify-center bg-yellow-500 text-black hover:bg-yellow-600"
                                disabled={isTrainingDone}
                                onClick={handleDailyTrainingClick}
                              >
                                <div className="flex items-center justify-center">
                                  <BookOpen className="mr-4 h-8 w-8" />
                                  <span>{isTrainingDone ? "Training Complete" : "Daily Training"}</span>
                                </div>
                              </Button>
                         </div>
                    </TooltipTrigger>
                    {isTrainingDone && (
                        <TooltipContent>
                            <p>You have completed your training for the day.</p>
                            <p>Your Guild Leader must reset it.</p>
                        </TooltipContent>
                    )}
                </Tooltip>
                
                <Tooltip>
                    <TooltipTrigger asChild>
                        <div tabIndex={0} className={`col-span-1 ${!(patrolSettings?.isPatrolsEnabled ?? true) ? 'cursor-not-allowed' : ''}`}>
                            <Button
                                size="lg"
                                className="w-full py-8 text-lg justify-center bg-green-500 text-white hover:bg-green-600"
                                disabled={!(patrolSettings?.isPatrolsEnabled ?? true)}
                                onClick={handlePatrolsClick}
                            >
                                <div className="flex items-center justify-center">
                                    <Footprints className="mr-4 h-8 w-8" />
                                    <span>Go on Patrol</span>
                                </div>
                            </Button>
                        </div>
                    </TooltipTrigger>
                    {!(patrolSettings?.isPatrolsEnabled ?? true) && (
                        <TooltipContent>
                            <p>The Guild Leader has currently paused Patrols. Check back later!</p>
                        </TooltipContent>
                    )}
                </Tooltip>
                
                 <Tooltip>
                    <TooltipTrigger asChild>
                        <div tabIndex={0} className={isDuelLimitReached ? 'cursor-not-allowed' : ''}>
                             <Button
                                size="lg"
                                className="w-full py-8 text-lg"
                                onClick={() => !isDuelLimitReached && setIsChallengeDialogOpen(true)}
                                disabled={isDuelLimitReached}
                              >
                                <div className="flex items-center justify-center">
                                  <Swords className="mr-4 h-8 w-8" />
                                  <span>Duel Arena</span>
                                </div>
                              </Button>
                        </div>
                    </TooltipTrigger>
                    {isDuelLimitReached && (
                        <TooltipContent>
                            <p>You have reached your daily duel limit.</p>
                             <p>Your Guild Leader must reset it.</p>
                        </TooltipContent>
                    )}
                </Tooltip>

              <Button size="lg" className="w-full py-8 text-lg" onClick={handleReadyForBattle}>
                <div className="flex items-center justify-center">
                  <Sparkles className="mr-4 h-8 w-8" />
                  <span>Ready for Battle</span>
                </div>
              </Button>

              <Link href="/dashboard/songs-and-stories" passHref className="w-full">
                <Button size="lg" className="w-full py-8 text-lg">
                  <div className="flex items-center justify-center">
                    <BookHeart className="mr-4 h-8 w-8" />
                    <span>Songs and Stories</span>
                  </div>
                </Button>
              </Link>

              <Link href="/dashboard/forge" passHref className="w-full">
                <Button size="lg" className="w-full py-8 text-lg">
                  <div className="flex items-center justify-center">
                    <Hammer className="mr-4 h-8 w-8" />
                    <span>The Forge</span>
                  </div>
                </Button>
              </Link>

              <Link href="/dashboard/missions" passHref className="w-full">
                <Button size="lg" className="w-full py-8 text-lg">
                  <div className="flex items-center justify-center">
                    <Star className="mr-4 h-8 w-8" />
                    <span>Special Missions</span>
                  </div>
                </Button>
              </Link>

              <Button size="lg" className="w-full py-8 text-lg" onClick={handleCheckCompany} disabled={isLoadingCompany}>
                <div className="flex items-center justify-center">
                  {isLoadingCompany ? <Loader2 className="mr-4 h-8 w-8 animate-spin" /> : <Briefcase className="mr-4 h-8 w-8" />}
                  <span>Check Company</span>
                </div>
              </Button>
              
              <Link href="/dashboard/powers" passHref className="w-full">
                <Button size="lg" className="w-full py-8 text-lg">
                  <div className="flex items-center justify-center">
                    <Dna className="mr-4 h-8 w-8" />
                    <span>Patrol Powers</span>
                  </div>
                </Button>
              </Link>

            </div>
          </div>

          <StatsCard student={student} levelingTable={levelingTable} />

          <div className="flex justify-center flex-wrap pt-6 gap-4">
            <Link href={`/armory${isTeacherPreview ? teacherPreviewQuery : ""}`} passHref>
              <Button variant="outline" className="h-auto py-4 px-6 border-2 border-amber-600 bg-white hover:bg-gray-100 text-gray-900">
                <div className="relative cursor-pointer transition-transform hover:scale-105 flex items-center gap-4">
                  <Gem className="h-12 w-12 text-amber-500" />
                  <div>
                    <h3 className="text-xl font-bold">The Vault</h3>
                    <p className="text-muted-foreground">Spend your gold!</p>
                  </div>
                </div>
              </Button>
            </Link>

            <Link href={`/dashboard/leaderboard${isTeacherPreview ? teacherPreviewQuery : ""}`} passHref>
              <Button variant="outline" className="h-auto py-4 px-6 border-2 border-yellow-400 bg-white hover:bg-gray-100 text-gray-900">
                <div className="relative cursor-pointer transition-transform hover:scale-105 flex items-center gap-4">
                  <Trophy className="h-12 w-12 text-yellow-400" />
                  <div>
                    <h3 className="text-xl font-bold">Leaderboards</h3>
                    <p className="text-muted-foreground">View top heroes!</p>
                  </div>
                </div>
              </Button>
            </Link>

            <Link href={`/dashboard/inventory${isTeacherPreview ? teacherPreviewQuery : ""}`} passHref>
              <Button variant="outline" className="h-auto py-4 px-6 border-2 border-purple-600 bg-white hover:bg-gray-100 text-gray-900">
                <div className="relative cursor-pointer transition-transform hover:scale-105 flex items-center gap-4">
                  <Package className="h-12 w-12 text-purple-500" />
                  <div>
                    <h3 className="text-xl font-bold">My Inventory</h3>
                    <p className="text-muted-foreground">View your items!</p>
                  </div>
                </div>
              </Button>
            </Link>
            
            <Link href="/dashboard/fortunes-wheel" passHref>
              <Button variant="outline" className="h-auto py-4 px-6 border-2 border-green-600 bg-white hover:bg-gray-100 text-gray-900">
                <div className="relative cursor-pointer transition-transform hover:scale-105 flex items-center gap-4">
                  <Dices className="h-12 w-12 text-green-500" />
                  <div>
                    <h3 className="text-xl font-bold">Fortune's Wheel</h3>
                    <p className="text-muted-foreground">Test your luck!</p>
                  </div>
                </div>
              </Button>
            </Link>

            <Button
              variant="outline"
              className="h-auto py-4 px-6 border-2 border-sky-600 bg-white hover:bg-gray-100 text-gray-900"
              onClick={() => setIsAvatarLogOpen(true)}
            >
              <div className="relative cursor-pointer transition-transform hover:scale-105 flex items-center gap-4">
                <ScrollText className="h-12 w-12 text-sky-500" />
                <div>
                  <h3 className="text-xl font-bold">Avatar Log</h3>
                  <p className="text-muted-foreground">See your history.</p>
                </div>
              </div>
            </Button>

            <Link href="/dashboard/guild-hall" passHref>
              <Button variant="outline" className="h-auto py-4 px-6 border-2 border-blue-600 bg-white hover:bg-gray-100 text-gray-900">
                <div className="relative cursor-pointer transition-transform hover:scale-105 flex items-center gap-4">
                  <Briefcase className="h-12 w-12 text-blue-500" />
                  <div>
                    <h3 className="text-xl font-bold">The Guild Hall</h3>
                    <p className="text-muted-foreground">Chat with your guild!</p>
                  </div>
                </div>
              </Button>
            </Link>
          </div>

           {/* Out of Combat Powers Section */}
           <div className="pt-6">
            {(student.class === "Mage" || student.class === "Healer" || student.class === "Guardian") && !isTeacherPreview && (
              <div className="flex justify-center gap-4 mt-4">
                {(student.class === "Mage" ? magePowers : student.class === "Healer" ? healerPowers : guardianPowers).map((power) => (
                  <Tooltip key={power.name}>
                    <TooltipTrigger asChild>
                      <Button
                        variant="outline"
                        size="icon"
                        className="w-24 h-24 rounded-full border-4 bg-background/80 overflow-hidden disabled:opacity-50"
                        onClick={() => handleOpenPowerDialog(power.name)}
                        disabled={student.level < power.level}
                      >
                        <Image src={power.imageUrl} alt={power.name} width={100} height={100} className="rounded-full object-cover" />
                      </Button>
                    </TooltipTrigger>
                    <TooltipContent side="top" className="max-w-xs whitespace-normal">
                      <p className="font-bold">
                        {power.name} (Lvl {power.level})
                      </p>
                      <p>{power.description}</p>
                      <p className="text-blue-500 font-semibold">Cost: {power.mpCost > 0 ? `${power.mpCost} MP` : "Special"}</p>
                    </TooltipContent>
                  </Tooltip>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </TooltipProvider>
  );
}

