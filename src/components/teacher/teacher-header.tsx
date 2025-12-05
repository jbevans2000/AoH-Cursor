
'use client';

import { useState, useEffect } from 'react';
import { School, LogOut, LifeBuoy, Shield, User as UserIcon, MessageSquare, Rss, CheckCheck, BookOpen, Briefcase, ChevronDown, LayoutDashboard, Gamepad2 } from "lucide-react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { useRouter } from "next/navigation";
import { auth, db } from "@/lib/firebase";
import { signOut, onAuthStateChanged, type User } from "firebase/auth";
import { doc, getDoc, onSnapshot, collection, query, orderBy, limit, getDocs } from "firebase/firestore";
import { useToast } from "@/hooks/use-toast";
import { Bug, Lightbulb } from "lucide-react";
import { TeacherAdminMessageDialog } from './teacher-admin-message-dialog';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  DropdownMenuLabel,
} from "@/components/ui/dropdown-menu"
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/components/ui/dialog';
import type { Permissions } from '@/app/teacher/profile/page';


interface TeacherHeaderProps {
    isAdminPreview?: boolean;
    permissions?: Permissions;
}

export function TeacherHeader({ isAdminPreview = false, permissions }: TeacherHeaderProps) {
  const router = useRouter();
  const { toast } = useToast();
  const [isFeedbackPanelVisible, setIsFeedbackPanelVisible] = useState(false);
  const [teacher, setTeacher] = useState<User | null>(null);
  const [isMessageDialogOpen, setIsMessageDialogOpen] = useState(false);
  const [hasUnreadAdminMessages, setHasUnreadAdminMessages] = useState(false);
  const [hasNewBroadcasts, setHasNewBroadcasts] = useState(false);
  const [isCoTeacher, setIsCoTeacher] = useState(false);
  const [isManageGuildsOpen, setIsManageGuildsOpen] = useState(false);

  useEffect(() => {
    const unsubscribeAuth = onAuthStateChanged(auth, async (currentUser) => {
        if(currentUser) {
            setTeacher(currentUser);
             const teacherDocRef = doc(db, 'teachers', currentUser.uid);
            const teacherDocSnap = await getDoc(teacherDocRef);
            if (teacherDocSnap.exists() && teacherDocSnap.data().accountType === 'co-teacher') {
                setIsCoTeacher(true);
            }
        }
    });

    const settingsRef = doc(db, 'settings', 'global');
    const unsubscribeSettings = onSnapshot(settingsRef, (docSnap) => {
        if (docSnap.exists()) {
            setIsFeedbackPanelVisible(docSnap.data().isFeedbackPanelVisible || false);
        }
    });

    return () => {
        unsubscribeAuth();
        unsubscribeSettings();
    };
  }, []);
  
  useEffect(() => {
    if (!teacher) return;
    
    const teacherRef = doc(db, 'teachers', teacher.uid);
    const unsubscribeTeacher = onSnapshot(teacherRef, (docSnap) => {
        if (docSnap.exists()) {
            const teacherData = docSnap.data();
            setHasUnreadAdminMessages(teacherData.hasUnreadAdminMessages || false);

            const lastSeenTimestamp = teacherData.lastSeenBroadcastTimestamp?.toDate() ?? new Date(0);
            
            // Check for new broadcasts
            const broadcastsRef = collection(db, 'settings', 'global', 'broadcasts');
            const q = query(broadcastsRef, orderBy('sentAt', 'desc'), limit(1));
            getDocs(q).then(snapshot => {
                if (!snapshot.empty) {
                    const latestBroadcast = snapshot.docs[0].data();
                    if (latestBroadcast.sentAt) {
                        const latestTimestamp = latestBroadcast.sentAt.toDate();
                        if (latestTimestamp > lastSeenTimestamp) {
                            setHasNewBroadcasts(true);
                        } else {
                            setHasNewBroadcasts(false);
                        }
                    }
                }
            });
        }
    });

    return () => unsubscribeTeacher();
  }, [teacher]);


  const handleLogout = async () => {
    try {
        await signOut(auth);
        toast({
            title: 'Logged Out',
            description: 'You have been successfully logged out.',
        });
        router.push('/');
    } catch (error) {
        console.error("Error signing out: ", error);
        toast({
            variant: 'destructive',
            title: 'Logout Failed',
            description: 'There was an issue signing you out. Please try again.',
        });
    }
  };

  return (
    <>
      <TeacherAdminMessageDialog isOpen={isMessageDialogOpen} onOpenChange={setIsMessageDialogOpen} />
       <Dialog open={isManageGuildsOpen} onOpenChange={setIsManageGuildsOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Manage Guilds</DialogTitle>
            <DialogDescription>
              Create, rename, or delete your classroom guilds here.
            </DialogDescription>
          </DialogHeader>
          {/* Placeholder Content */}
          <div className="py-4">
            <p className="text-center text-muted-foreground">Guild management functionality will be added here in the next phase.</p>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setIsManageGuildsOpen(false)}>Close</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <header className="sticky top-0 z-30 flex h-16 items-center gap-4 border-b bg-background/80 px-4 backdrop-blur-sm md:px-6">
        <DropdownMenu>
            <DropdownMenuTrigger asChild>
                <Button variant="ghost" className="flex items-center gap-2 font-semibold text-xl">
                    <School className="h-6 w-6 text-primary" />
                    My Guilds
                    <ChevronDown className="h-5 w-5" />
                </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent>
                <DropdownMenuLabel>Switch Guild</DropdownMenuLabel>
                <DropdownMenuSeparator />
                {/* This will be populated with guilds in a future step */}
                <DropdownMenuItem disabled>Primary Guild (Default)</DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem onSelect={() => setIsManageGuildsOpen(true)}>
                    <Briefcase className="mr-2 h-4 w-4" />
                    <span>Manage Guilds</span>
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => router.push('/teacher/dashboard')}>
                    <LayoutDashboard className="mr-2 h-4 w-4" />
                    <span>Main Podium</span>
                </DropdownMenuItem>
            </DropdownMenuContent>
        </DropdownMenu>

        <div className="ml-auto flex items-center gap-2">
          {isFeedbackPanelVisible && (
              <>
                 <Button variant="outline" size="sm" onClick={() => router.push('/teacher/feedback?type=bug')}>
                      <Bug className="mr-2 h-4 w-4" /> Report a Bug
                  </Button>
                 <Button variant="outline" size="sm" onClick={() => router.push('/teacher/feedback?type=feature')}>
                      <Lightbulb className="mr-2 h-4 w-4" /> Request a Feature
                  </Button>
              </>
          )}
          {isAdminPreview && (
              <Button variant="secondary" onClick={() => router.push('/admin/dashboard')}>
                  <Shield className="mr-2 h-5 w-5" />
                  Return to Admin Dashboard
              </Button>
          )}
          {(!isCoTeacher || permissions?.canManageSharedContent) && (
            <Button variant="outline" onClick={() => router.push('/teacher/library')}>
                <BookOpen className="mr-2 h-5 w-5" />
                The Royal Library
            </Button>
          )}
          <Button variant="outline" onClick={() => router.push('/teacher/broadcasts')} className="relative">
                <Rss className="mr-2 h-5 w-5" />
                Announcements
                {hasNewBroadcasts && <span className="absolute top-1 right-1 flex h-3 w-3 rounded-full bg-red-600 animate-pulse" />}
            </Button>
          <Button variant="outline" onClick={() => setIsMessageDialogOpen(true)} className="relative">
              <MessageSquare className="mr-2 h-5 w-5" />
              Contact Admin
              {hasUnreadAdminMessages && <span className="absolute top-1 right-1 flex h-3 w-3 rounded-full bg-red-600 animate-pulse" />}
          </Button>
          <Button variant="outline" onClick={() => router.push('/teacher/profile')}>
              <UserIcon className="mr-2 h-5 w-5" />
              My Profile
          </Button>
          <Button variant="outline" onClick={() => router.push('/teacher/help')}>
              <LifeBuoy className="mr-2 h-5 w-5" />
              Help
          </Button>
          <Button onClick={handleLogout} className="bg-amber-500 hover:bg-amber-600 text-white">
            <LogOut className="mr-2 h-5 w-5" />
            Logout
          </Button>
        </div>
      </header>
    </>
  );
}
