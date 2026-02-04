
'use client';

import { useState, useEffect, useMemo } from 'react';
import { useRouter } from 'next/navigation';
import { collection, query, onSnapshot, orderBy, where, getDoc, doc } from 'firebase/firestore';
import { db, auth } from '@/lib/firebase';
import { TeacherHeader } from '@/components/teacher/teacher-header';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { Button } from '@/components/ui/button';
import { ArrowLeft, BookOpen, Trash2, Loader2, User as UserIcon, Search } from 'lucide-react';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { onAuthStateChanged, type User } from 'firebase/auth';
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
} from "@/components/ui/alert-dialog";
import { useToast } from '@/hooks/use-toast';
import { clearGameLog } from '@/ai/flows/manage-student';
import { ClientOnlyTime } from '@/components/client-only-time';
import { useGuild } from '@/context/GuildContext';
import type { Student } from '@/lib/data';
import { Input } from '@/components/ui/input';
import { AvatarLogDialog } from '@/components/dashboard/avatar-log-dialog';
import { ScrollArea } from '@/components/ui/scroll-area';
import type { LogCategory } from '@/lib/gamelog';

interface GameLogEntry {
  id: string;
  timestamp: {
    seconds: number;
    nanoseconds: number;
  };
  category: LogCategory;
  description: string;
}

export default function GameLogPage() {
  const router = useRouter();
  const { toast } = useToast();
  const [logs, setLogs] = useState<GameLogEntry[]>([]);
  const [filteredLogs, setFilteredLogs] = useState<GameLogEntry[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isDeleting, setIsDeleting] = useState(false);
  const [activeTab, setActiveTab] = useState('all');
  const [teacher, setTeacher] = useState<User | null>(null);
  const [teacherUidToUse, setTeacherUidToUse] = useState<string | null>(null);

  // New state for student logs
  const [allStudents, setAllStudents] = useState<Student[]>([]);
  const { activeGuild } = useGuild();
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedStudent, setSelectedStudent] = useState<Student | null>(null);
  const [isLogDialogOpen, setIsLogDialogOpen] = useState(false);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (user) => {
        if (user) {
            setTeacher(user);
            const teacherDocRef = doc(db, 'teachers', user.uid);
            const teacherDocSnap = await getDoc(teacherDocRef);
            if (teacherDocSnap.exists() && teacherDocSnap.data().accountType === 'co-teacher') {
                setTeacherUidToUse(teacherDocSnap.data().mainTeacherUid);
            } else {
                setTeacherUidToUse(user.uid);
            }
        } else {
            router.push('/teacher/login');
        }
    });
    return () => unsubscribe();
  }, [router]);

  useEffect(() => {
    if (!teacherUidToUse) return;

    setIsLoading(true);
    const logsQuery = query(collection(db, 'teachers', teacherUidToUse, 'gameLog'), orderBy('timestamp', 'desc'));
    
    const unsubLogs = onSnapshot(logsQuery, (querySnapshot) => {
      const logsData = querySnapshot.docs.map(doc => ({
        id: doc.id,
        ...doc.data()
      } as GameLogEntry));
      setLogs(logsData);
    }, (error) => {
      console.error("Error fetching game logs:", error);
    });
    
    const studentsQuery = query(collection(db, 'teachers', teacherUidToUse, 'students'), orderBy('studentName'));
    const unsubStudents = onSnapshot(studentsQuery, (querySnapshot) => {
        setAllStudents(querySnapshot.docs.map(doc => ({ uid: doc.id, ...doc.data() } as Student)));
        setIsLoading(false);
    });

    return () => {
        unsubLogs();
        unsubStudents();
    };
  }, [teacherUidToUse]);
  
  useEffect(() => {
      if (activeTab === 'all') {
          setFilteredLogs(logs);
      } else {
          setFilteredLogs(logs.filter(log => log.category === activeTab.toUpperCase()));
      }
  }, [activeTab, logs]);
  
  const filteredStudents = useMemo(() => {
    if (!activeGuild) return [];
    let studentsInGuild = allStudents.filter(s => (s.guildId || 'primary') === activeGuild.id);
    
    if (searchTerm) {
      studentsInGuild = studentsInGuild.filter(s => 
        s.studentName.toLowerCase().includes(searchTerm.toLowerCase()) ||
        s.characterName.toLowerCase().includes(searchTerm.toLowerCase())
      );
    }
    return studentsInGuild;
  }, [allStudents, activeGuild, searchTerm]);

  const handleClearLog = async () => {
    if (!teacherUidToUse) return;
    setIsDeleting(true);
    try {
        const result = await clearGameLog({ teacherUid: teacherUidToUse });
        if (result.success) {
            toast({ title: "Game Log Cleared", description: "All log entries have been permanently deleted." });
        } else {
            throw new Error(result.error);
        }
    } catch (error: any) {
        toast({ variant: "destructive", title: "Error", description: "Could not clear the game log. Please try again." });
        console.error("Error clearing game log:", error);
    } finally {
        setIsDeleting(false);
    }
  }

  const renderLogList = (logList: GameLogEntry[]) => {
      if (isLoading) {
          return (
              <div className="space-y-2">
                  {Array.from({ length: 10 }).map((_, i) => <Skeleton key={i} className="h-8 w-full" />)}
              </div>
          )
      }

      if (logList.length === 0) {
          return <p className="text-muted-foreground text-center py-8">No events recorded for this category yet.</p>
      }

      return (
          <ul className="space-y-2">
              {logList.map(log => (
                  <li key={log.id} className="flex items-start justify-between p-3 rounded-md bg-secondary/50">
                      <span>{log.description}</span>
                      <span className="text-xs text-muted-foreground whitespace-nowrap pl-4">
                          {log.timestamp && <ClientOnlyTime date={new Date(log.timestamp.seconds * 1000)} />}
                      </span>
                  </li>
              ))}
          </ul>
      )
  }

  return (
    <>
        {selectedStudent && teacherUidToUse && (
             <AvatarLogDialog 
                isOpen={isLogDialogOpen}
                onOpenChange={setIsLogDialogOpen}
                student={selectedStudent}
            />
        )}
        <div className="relative flex min-h-screen w-full flex-col">
           <div 
              className="absolute inset-0 -z-10"
              style={{
                  backgroundImage: `url('https://firebasestorage.googleapis.com/v0/b/academy-heroes-mziuf.firebasestorage.app/o/Web%20Backgrounds%2FArchives.jpg?alt=media&token=1bbfbdcd-fb4a-4139-9a8d-44603c19a86c')`,
                  backgroundSize: 'cover',
                  backgroundPosition: 'center',
                  opacity: 0.25,
              }}
            />
          <TeacherHeader />
          <main className="flex-1 p-4 md:p-6 lg:p-8">
            <div className="max-w-6xl mx-auto space-y-6">
              <div className="flex justify-between items-center">
                <Button variant="outline" onClick={() => router.push('/teacher/dashboard')}>
                    <ArrowLeft className="mr-2 h-4 w-4" />
                    Back to Podium
                </Button>
                <AlertDialog>
                    <AlertDialogTrigger asChild>
                        <Button variant="destructive" disabled={isDeleting || logs.length === 0}>
                            {isDeleting ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Trash2 className="mr-2 h-4 w-4" />}
                            Clear Log
                        </Button>
                    </AlertDialogTrigger>
                    <AlertDialogContent>
                        <AlertDialogHeader>
                            <AlertDialogTitle>Are you sure you want to clear the entire game log?</AlertDialogTitle>
                            <AlertDialogDescription>
                                This action cannot be undone. All recorded game events will be permanently deleted.
                            </AlertDialogDescription>
                        </AlertDialogHeader>
                        <AlertDialogFooter>
                            <AlertDialogCancel>Cancel</AlertDialogCancel>
                            <AlertDialogAction onClick={handleClearLog} disabled={isDeleting}>
                                {isDeleting && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                                Yes, Clear Log
                            </AlertDialogAction>
                        </AlertDialogFooter>
                    </AlertDialogContent>
                </AlertDialog>
              </div>

              <Card className="shadow-lg bg-card/80">
                <CardHeader>
                  <div className="flex items-center gap-4">
                    <BookOpen className="h-8 w-8 text-primary" />
                    <div>
                        <CardTitle className="text-3xl">The Chronicler's Scroll</CardTitle>
                        <CardDescription>A real-time record of all events happening in your game.</CardDescription>
                    </div>
                  </div>
                </CardHeader>
                <CardContent>
                    <Tabs value={activeTab} onValueChange={setActiveTab} className="w-full">
                        <TabsList className="grid w-full grid-cols-7">
                            <TabsTrigger value="all">All Events</TabsTrigger>
                            <TabsTrigger value="BOSS_BATTLE">Boss Battles</TabsTrigger>
                            <TabsTrigger value="DUEL">Duels</TabsTrigger>
                            <TabsTrigger value="PATROL">Patrols</TabsTrigger>
                            <TabsTrigger value="CHAPTER">Chapters</TabsTrigger>
                            <TabsTrigger value="ACCOUNT">Account</TabsTrigger>
                            <TabsTrigger value="GAMEMASTER">Gamemaster</TabsTrigger>
                        </TabsList>
                        <TabsContent value={activeTab} className="mt-4 max-h-[60vh] overflow-y-auto p-2">
                           {renderLogList(filteredLogs)}
                        </TabsContent>
                    </Tabs>
                </CardContent>
              </Card>

              <Card>
                <CardHeader>
                    <CardTitle>Student Activity Logs</CardTitle>
                    <CardDescription>Select a student to view their detailed log of XP, Gold, HP, and MP changes.</CardDescription>
                </CardHeader>
                <CardContent>
                     <div className="relative mb-4">
                        <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-5 w-5 text-muted-foreground" />
                        <Input
                            placeholder="Search students in current guild..."
                            value={searchTerm}
                            onChange={(e) => setSearchTerm(e.target.value)}
                            className="pl-10"
                        />
                    </div>
                    <ScrollArea className="h-96 border rounded-md">
                        <div className="p-2">
                            {filteredStudents.length === 0 ? (
                                <p className="text-center text-muted-foreground p-4">No students match your search or active guild.</p>
                            ) : (
                                filteredStudents.map(student => (
                                    <div
                                        key={student.uid}
                                        className="flex items-center justify-between p-2 rounded-md hover:bg-accent cursor-pointer"
                                        onClick={() => { setSelectedStudent(student); setIsLogDialogOpen(true); }}
                                    >
                                        <div className="flex items-center gap-2">
                                            <UserIcon className="h-5 w-5" />
                                            <div>
                                                <p className="font-semibold">{student.characterName}</p>
                                                <p className="text-xs text-muted-foreground">{student.studentName}</p>
                                            </div>
                                        </div>
                                    </div>
                                ))
                            )}
                        </div>
                    </ScrollArea>
                </CardContent>
              </Card>

            </div>
          </main>
        </div>
    </>
  );
}
