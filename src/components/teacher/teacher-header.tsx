
'use client';

import { useState, useEffect, useMemo } from 'react';
import { School, LogOut, LifeBuoy, Shield, User as UserIcon, MessageSquare, Rss, CheckCheck, BookOpen, Briefcase, ChevronDown, LayoutDashboard, Gamepad2, PlusCircle, Edit, Trash2, Loader2 } from "lucide-react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { useRouter } from "next/navigation";
import { auth, db } from "@/lib/firebase";
import { signOut, onAuthStateChanged, type User } from "firebase/auth";
import { doc, getDoc, onSnapshot, collection, query, orderBy, limit, getDocs, updateDoc, serverTimestamp, addDoc, deleteDoc, writeBatch } from "firebase/firestore";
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
import { createGuild, updateGuild, deleteGuild, type Guild } from '@/ai/flows/manage-guilds';
import { Input } from '../ui/input';
import { Label } from '../ui/label';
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


function ManageGuildsDialog({ isOpen, onOpenChange, guilds, teacher }: { isOpen: boolean, onOpenChange: (open: boolean) => void, guilds: Guild[], teacher: User | null }) {
    const { toast } = useToast();
    const [newGuildName, setNewGuildName] = useState('');
    const [editingGuild, setEditingGuild] = useState<Guild | null>(null);
    const [guildToDelete, setGuildToDelete] = useState<Guild | null>(null);
    const [isSaving, setIsSaving] = useState(false);
    const [isDeleting, setIsDeleting] = useState(false);

    const handleSave = async () => {
        if (!teacher || !newGuildName.trim()) return;
        setIsSaving(true);
        try {
            if (editingGuild) {
                await updateGuild(teacher.uid, editingGuild.id, newGuildName);
                toast({ title: 'Guild Renamed' });
            } else {
                await createGuild(teacher.uid, newGuildName);
                toast({ title: 'Guild Created' });
            }
            setNewGuildName('');
            setEditingGuild(null);
        } catch (error: any) {
            toast({ variant: 'destructive', title: 'Error', description: error.message });
        } finally {
            setIsSaving(false);
        }
    };
    
    const handleDelete = async () => {
        if (!teacher || !guildToDelete) return;
        setIsDeleting(true);
        try {
            await deleteGuild(teacher.uid, guildToDelete.id);
            toast({ title: 'Guild Deleted' });
        } catch (error: any) {
             toast({ variant: 'destructive', title: 'Error', description: error.message });
        } finally {
            setIsDeleting(false);
            setGuildToDelete(null);
        }
    }

    const primaryGuild = guilds.find(g => g.isPrimary);

    return (
        <>
            <AlertDialog open={!!guildToDelete} onOpenChange={() => setGuildToDelete(null)}>
                <AlertDialogContent>
                    <AlertDialogHeader>
                        <AlertDialogTitle>Delete Guild "{guildToDelete?.name}"?</AlertDialogTitle>
                        <AlertDialogDescription>
                            This action cannot be undone. You will need to re-assign any students in this guild.
                        </AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                        <AlertDialogCancel>Cancel</AlertDialogCancel>
                        <AlertDialogAction onClick={handleDelete} disabled={isDeleting} className="bg-destructive hover:bg-destructive/90">
                           {isDeleting ? <Loader2 className="mr-2 h-4 w-4 animate-spin"/> : null} Delete
                        </AlertDialogAction>
                    </AlertDialogFooter>
                </AlertDialogContent>
            </AlertDialog>
            <Dialog open={isOpen} onOpenChange={onOpenChange}>
                <DialogContent>
                    <DialogHeader>
                        <DialogTitle>Manage Guilds</DialogTitle>
                        <DialogDescription>
                            Create, rename, or delete your classroom guilds.
                        </DialogDescription>
                    </DialogHeader>
                    <div className="py-4 space-y-4">
                        <div className="flex gap-2">
                            <Input
                                value={newGuildName}
                                onChange={(e) => setNewGuildName(e.target.value)}
                                placeholder={editingGuild ? `Rename "${editingGuild.name}"` : "New Guild Name"}
                            />
                            <Button onClick={handleSave} disabled={isSaving}>
                                {isSaving ? <Loader2 className="mr-2 h-4 w-4 animate-spin"/> : editingGuild ? <Edit className="mr-2 h-4 w-4"/> : <PlusCircle className="mr-2 h-4 w-4"/>}
                                {editingGuild ? 'Rename' : 'Add'}
                            </Button>
                            {editingGuild && <Button variant="ghost" onClick={() => { setEditingGuild(null); setNewGuildName(''); }}>Cancel</Button>}
                        </div>
                        <div className="space-y-2 max-h-64 overflow-y-auto">
                            {guilds.map(guild => (
                                <div key={guild.id} className="flex items-center justify-between p-2 border rounded-md">
                                    <p className="font-semibold">{guild.name} {guild.isPrimary && <span className="text-xs text-muted-foreground">(Primary)</span>}</p>
                                    <div className="flex gap-1">
                                        <Button variant="ghost" size="icon" onClick={() => { setEditingGuild(guild); setNewGuildName(guild.name); }}><Edit className="h-4 w-4" /></Button>
                                        {!guild.isPrimary && <Button variant="ghost" size="icon" onClick={() => setGuildToDelete(guild)}><Trash2 className="h-4 w-4 text-destructive" /></Button>}
                                    </div>
                                </div>
                            ))}
                        </div>
                    </div>
                </DialogContent>
            </Dialog>
        </>
    );
}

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
  const [guilds, setGuilds] = useState<Guild[]>([]);
  const [mainTeacherName, setMainTeacherName] = useState('');

  useEffect(() => {
    const unsubscribeAuth = onAuthStateChanged(auth, async (currentUser) => {
        if(currentUser) {
            setTeacher(currentUser);
             const teacherDocRef = doc(db, 'teachers', currentUser.uid);
            const teacherDocSnap = await getDoc(teacherDocRef);
            if (teacherDocSnap.exists()) {
                const data = teacherDocSnap.data();
                setMainTeacherName(data.name || 'Your Guild');
                if (data.accountType === 'co-teacher') {
                    setIsCoTeacher(true);
                }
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
    
     // Fetch guilds
    const guildsRef = collection(db, 'teachers', teacher.uid, 'guilds');
    const qGuilds = query(guildsRef, orderBy('createdAt', 'asc'));
    const unsubscribeGuilds = onSnapshot(qGuilds, snapshot => {
        const guildsData = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as Guild));
        if (guildsData.length === 0) {
            guildsData.push({ id: 'primary', name: mainTeacherName, isPrimary: true, createdAt: serverTimestamp() });
        } else {
            guildsData[0].isPrimary = true;
        }
        setGuilds(guildsData);
    });

    return () => {
        unsubscribeTeacher();
        unsubscribeGuilds();
    }
  }, [teacher, mainTeacherName]);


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
  
    const primaryGuild = guilds.find(g => g.isPrimary);

  return (
    <>
      <TeacherAdminMessageDialog isOpen={isMessageDialogOpen} onOpenChange={setIsMessageDialogOpen} />
      <ManageGuildsDialog isOpen={isManageGuildsOpen} onOpenChange={setIsManageGuildsOpen} guilds={guilds} teacher={teacher} />
      <header className="sticky top-0 z-30 flex h-16 items-center gap-4 border-b bg-background/80 px-4 backdrop-blur-sm md:px-6">
        <DropdownMenu>
            <DropdownMenuTrigger asChild>
                <Button variant="ghost" className="flex items-center gap-2 font-semibold text-xl">
                    <Briefcase className="h-6 w-6 text-primary" />
                    {primaryGuild?.name || 'My Guild'}
                    <ChevronDown className="h-5 w-5" />
                </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent>
                <DropdownMenuLabel>Switch Guild</DropdownMenuLabel>
                <DropdownMenuSeparator />
                {guilds.map(guild => (
                     <DropdownMenuItem key={guild.id} disabled>
                        {guild.name}
                        {guild.isPrimary && <span className="ml-2 text-xs text-muted-foreground">(Primary)</span>}
                    </DropdownMenuItem>
                ))}
                <DropdownMenuSeparator />
                <DropdownMenuItem onSelect={() => setIsManageGuildsOpen(true)}>
                    <Edit className="mr-2 h-4 w-4" />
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
