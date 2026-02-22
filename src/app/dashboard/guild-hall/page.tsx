
'use client';

import { useState, useEffect, useRef, useMemo } from 'react';
import { useRouter } from 'next/navigation';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { collection, onSnapshot, query, orderBy, doc, getDoc, updateDoc, writeBatch, Timestamp, serverTimestamp, getDocs, where, addDoc } from 'firebase/firestore';
import { db, auth, app } from '@/lib/firebase';
import { TeacherHeader } from '@/components/teacher/teacher-header';
import { DashboardHeader } from '@/components/dashboard/header';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Textarea } from '@/components/ui/textarea';
import { ScrollArea } from '@/components/ui/scroll-area';
import { useToast } from '@/hooks/use-toast';
import { Loader2, Send, ArrowLeft, ShieldAlert, Trash2, Download, Users, Swords } from 'lucide-react';
import { sendGuildHallMessage, clearGuildHallChat } from '@/ai/flows/manage-messages';
import { cn } from '@/lib/utils';
import { ClientOnlyTime } from '@/components/client-only-time';
import type { Company, Student, Teacher } from '@/lib/data';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import jsPDF from 'jspdf';
import Image from 'next/image';
import { updatePresence } from '@/lib/presence';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip';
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
import { getDuelSettings, type DuelSettings } from '@/lib/duel-settings-client';
import { ChallengeDialog } from '@/components/dashboard/challenge-dialog';
import { Switch } from '@/components/ui/switch';
import { Label } from '@/components/ui/label';


interface GuildHallMessage {
    id: string;
    text: string;
    senderName: string;
    senderUid: string;
    isTeacher: boolean;
    companyId?: string;
    timestamp: any; // Firestore ServerTimestamp
}

export default function GuildHallPage() {
    const router = useRouter();
    const { toast } = useToast();
    const [user, setUser] = useState<User | null>(null);
    const [student, setStudent] = useState<Student | null>(null);
    const [messages, setMessages] = useState<GuildHallMessage[]>([]);
    const [newMessage, setNewMessage] = useState('');
    const [isSending, setIsSending] = useState(false);
    const [isLoading, setIsLoading] = useState(true);
    const [teacherData, setTeacherData] = useState<(Teacher & {id: string}) | null>(null);
    const messagesEndRef = useRef<HTMLDivElement>(null);
    const [companies, setCompanies] = useState<Company[]>([]);
    const [isClearing, setIsClearing] = useState(false);
    const [isClearConfirmOpen, setIsClearConfirmOpen] = useState(false);
    const [allStudents, setAllStudents] = useState<Student[]>([]);
    const [presentUsers, setPresentUsers] = useState<(Student | Teacher)[]>([]);
    
    const [isChallengeDialogOpen, setIsChallengeDialogOpen] = useState(false);
    const [opponentToChallenge, setOpponentToChallenge] = useState<Student | null>(null);
    const [activeDuelRequest, setActiveDuelRequest] = useState<any>(null);
    const [duelSettings, setDuelSettings] = useState<DuelSettings | null>(null);
    
    const [mainTeacherUid, setMainTeacherUid] = useState<string | null>(null);
    const [isUpdatingSetting, setIsUpdatingSetting] = useState(false);


    useEffect(() => {
        const unsubscribe = onAuthStateChanged(auth, async (currentUser) => {
            if (currentUser) {
                setUser(currentUser);
                const teacherDocRef = doc(db, 'teachers', currentUser.uid);
                const teacherDocSnap = await getDoc(teacherDocRef);

                if (teacherDocSnap.exists()) {
                    const data = teacherDocSnap.data() as Teacher;
                    setTeacherData({ id: teacherDocSnap.id, ...data });
                    if (data.accountType === 'co-teacher' && data.mainTeacherUid) {
                        setMainTeacherUid(data.mainTeacherUid);
                    } else {
                        setMainTeacherUid(currentUser.uid);
                    }
                } else {
                    const studentMetaRef = doc(db, 'students', currentUser.uid);
                    const studentMetaSnap = await getDoc(studentMetaRef);
                    if (studentMetaSnap.exists()) {
                        const mainUid = studentMetaSnap.data().teacherUid;
                        setMainTeacherUid(mainUid);
                        const studentRef = doc(db, 'teachers', mainUid, 'students', currentUser.uid);
                        const studentSnap = await getDoc(studentRef);
                        if (studentSnap.exists()) {
                            setStudent({ uid: studentSnap.id, teacherUid: mainUid, ...studentSnap.data() } as Student);
                        }
                    }
                }
            } else {
                router.push('/');
            }
        });
        return () => unsubscribe();
    }, [router]);

    // This effect handles setting the presence status when the user enters/leaves the page.
    useEffect(() => {
        if (!mainTeacherUid || !user) return;

        updatePresence(mainTeacherUid, user.uid, 'In the Guild Hall');

        return () => {
            updatePresence(mainTeacherUid, user.uid, 'Dashboard');
        };
    }, [mainTeacherUid, user]);
    
    // Unified listener for all data
    useEffect(() => {
        if (!mainTeacherUid) return;
        setIsLoading(true);

        const unsubs: (() => void)[] = [];
        
        const mainTeacherRef = doc(db, 'teachers', mainTeacherUid);
        unsubs.push(onSnapshot(mainTeacherRef, (docSnap) => {
            if (docSnap.exists()) {
                const mainTeacherData = { id: docSnap.id, ...docSnap.data() } as Teacher & {id: string};
                
                if (user?.uid !== mainTeacherUid) {
                    // Co-teacher logic
                } else {
                    setTeacherData(mainTeacherData);
                }

                const studentsQuery = query(collection(db, 'teachers', mainTeacherUid, 'students'));
                const unsubStudents = onSnapshot(studentsQuery, (studentsSnapshot) => {
                    const studentsData = studentsSnapshot.docs.map(d => ({ uid: d.id, ...d.data() }) as Student);
                    setAllStudents(studentsData);
        
                    const presenceRef = doc(db, 'teachers', mainTeacherUid, 'presence', 'online');
                    const unsubPresence = onSnapshot(presenceRef, (presenceSnap) => {
                        const presenceData = presenceSnap.exists() ? presenceSnap.data().onlineStatus || {} : {};
                        const userUidsInHall = Object.keys(presenceData).filter(uid => presenceData[uid]?.location === 'In the Guild Hall');
                        const presentUsersData: (Student | Teacher)[] = [];
                        
                        for (const uid of userUidsInHall) {
                            const presentStudent = studentsData.find(s => s.uid === uid);
                            if (presentStudent) {
                                presentUsersData.push(presentStudent);
                            } else if (mainTeacherData && mainTeacherData.id === uid) {
                                presentUsersData.push(mainTeacherData);
                            }
                        }
                        setPresentUsers(presentUsersData);
                    });
                    unsubs.push(unsubPresence);
                });
                unsubs.push(unsubStudents);
            }
        }));

        const companiesQuery = query(collection(db, 'teachers', mainTeacherUid, 'companies'));
        unsubs.push(onSnapshot(companiesQuery, (snapshot) => {
            setCompanies(snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as Company)));
        }));

        const messagesQuery = query(collection(db, 'teachers', mainTeacherUid, 'guildHallMessages'), orderBy('timestamp', 'asc'));
        unsubs.push(onSnapshot(messagesQuery, (snapshot) => {
            setMessages(snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as GuildHallMessage)));
            setIsLoading(false); 
        }));
        
        if (user) {
            getDuelSettings(mainTeacherUid).then(setDuelSettings);

            const duelsRef = collection(db, 'teachers', mainTeacherUid, 'duels');
            const q = query(duelsRef, where('opponentUid', '==', user.uid), where('status', '==', 'pending'));
            unsubs.push(onSnapshot(q, (snapshot) => {
                setActiveDuelRequest(snapshot.empty ? null : { id: snapshot.docs[0].id, ...snapshot.docs[0].data() });
            }));
        }

        return () => {
            unsubs.forEach(unsub => unsub());
        };
    }, [mainTeacherUid, user]);


    const scrollToBottom = () => {
        messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    };

    useEffect(scrollToBottom, [messages]);
    
    const handleSendMessage = async (e?: React.FormEvent) => {
        e?.preventDefault();
        if (!newMessage.trim() || !user || !mainTeacherUid) return;
        
        const senderName = student?.characterName || teacherData?.characterName || teacherData?.name || user.displayName || 'Anonymous';
        const senderIsTeacher = !!teacherData && !student;
        const senderCompanyId = student?.companyId || (senderIsTeacher ? 'teacher' : undefined);

        setIsSending(true);
        try {
            await sendGuildHallMessage({
                teacherUid: mainTeacherUid,
                senderUid: user.uid,
                senderName: senderName,
                isTeacher: senderIsTeacher,
                companyId: senderCompanyId,
                text: newMessage,
            });
            setNewMessage('');
        } catch (error: any) {
            toast({ variant: 'destructive', title: 'Error', description: 'Could not send message.' });
        } finally {
            setIsSending(false);
        }
    };
    
    const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
        if (e.key === 'Enter' && !e.shiftKey) {
            e.preventDefault();
            handleSendMessage();
        }
    };
    
    const handleChallengeStudent = (opponent: Student) => {
        const challenger = teacherData || student;
        if (!challenger || !mainTeacherUid) {
             toast({ variant: 'destructive', title: 'Error', description: 'Could not identify the challenger.' });
            return;
        }
        
        setOpponentToChallenge(opponent);
        setIsChallengeDialogOpen(true);
    };
    
    const handleDuelRequestResponse = async (accept: boolean) => {
        if (!activeDuelRequest || !mainTeacherUid || !student) return;
        
        const duelRef = doc(db, 'teachers', mainTeacherUid, 'duels', activeDuelRequest.id);

        if (accept) {
            const studentRef = doc(db, 'teachers', mainTeacherUid, 'students', student.uid);
            const studentSnap = await getDoc(studentRef);
            if (!studentSnap.exists()) {
                toast({ variant: 'destructive', title: 'Error', description: 'Could not find your student data.' });
                return;
            }
            const freshStudentData = studentSnap.data() as Student;
            
            const settings = await getDuelSettings(mainTeacherUid);
            const duelsCompletedToday = freshStudentData.dailyDuelCount || 0;
            
            if (settings.isDailyLimitEnabled && duelsCompletedToday >= (settings.dailyDuelLimit || 999)) {
                toast({ variant: 'destructive', title: 'Daily Limit Reached', description: `You have already completed your daily limit of ${settings.dailyDuelLimit} duels.` });
                accept = false;
            }

            if (accept && activeDuelRequest.cost > 0 && freshStudentData.gold < activeDuelRequest.cost) {
                toast({ variant: 'destructive', title: 'Not Enough Gold!', description: `You need ${activeDuelRequest.cost} Gold to accept this duel.` });
                accept = false;
            }
        }
        
        if (accept) {
            await updateDoc(duelRef, { status: 'active' });
            router.push(`/duel/${activeDuelRequest.id}`);
        } else {
            await updateDoc(duelRef, { status: 'declined' });
        }
        setActiveDuelRequest(null);
    };

    const handleToggleSetting = async (field: 'isChatEnabled' | 'isCompanyChatActive', value: boolean) => {
        if (!mainTeacherUid) return;
        setIsUpdatingSetting(true);
        const teacherRef = doc(db, 'teachers', mainTeacherUid);
        try {
            await updateDoc(teacherRef, { [field]: value });
            toast({ title: 'Setting Updated', description: `Chat setting has been changed.` });
        } catch (error) {
            toast({ variant: 'destructive', title: 'Error', description: 'Could not update setting.' });
        } finally {
            setIsUpdatingSetting(false);
        }
    };
    
    const handleClearChat = async () => {
        if (!mainTeacherUid) return;
        setIsClearing(true);
        try {
            const result = await clearGuildHallChat({ teacherUid: mainTeacherUid });
            if (result.success) {
                toast({ title: "History Cleared", description: "The message history has been deleted." });
            } else {
                throw new Error(result.error);
            }
        } catch (error: any) {
            toast({ variant: 'destructive', title: 'Error', description: error.message });
        } finally {
            setIsClearing(false);
            setIsClearConfirmOpen(false);
        }
    };

    const handleDownloadChat = () => {
        const doc = new jsPDF();
        let y = 10;
        doc.setFontSize(16);
        doc.text("Guild Hall Chat Transcript", 10, y);
        y += 10;
        doc.setFontSize(10);
        messages.forEach(msg => {
            if (y > 280) {
                doc.addPage();
                y = 10;
            }
            const date = new Date(msg.timestamp.seconds * 1000).toLocaleString();
            const text = `${date} - ${msg.senderName}: ${msg.text}`;
            const splitText = doc.splitTextToSize(text, 180);
            doc.text(splitText, 10, y);
            y += (splitText.length * 5) + 5;
        });
        doc.save('guild-hall-chat.pdf');
    };


    const getCompanyColor = (companyId?: string): React.CSSProperties => {
        if (companyId === 'teacher') return { backgroundColor: 'black' };
        if (!companyId) return { backgroundColor: 'gray' };
        const company = companies.find(c => c.id === companyId);
        return company?.color ? { backgroundColor: company.color } : {};
    };

    const isChatEnabled = teacherData?.isChatEnabled ?? true;
    const isCompanyChatActive = teacherData?.isCompanyChatActive ?? false;

    const filteredMessages = useMemo(() => {
        if (isCompanyChatActive && student?.companyId) {
            return messages.filter(msg => msg.companyId === student.companyId || msg.isTeacher);
        }
        return messages;
    }, [messages, isCompanyChatActive, student]);
    
    const currentCompany = student?.companyId ? companies.find(c => c.id === student.companyId) : null;

    return (
        <div className="relative flex min-h-screen w-full flex-col">
            <div 
                className="absolute inset-0 -z-10"
                style={{
                    backgroundImage: `url('https://firebasestorage.googleapis.com/v0/b/academy-heroes-mziuf.firebasestorage.app/o/Web%20Backgrounds%2FGuild%20Hall.jpg?alt=media&token=b58a4615-2b4e-49b8-82ea-69aa003344cb')`,
                    backgroundSize: 'cover',
                    backgroundPosition: 'center',
                    backgroundAttachment: 'fixed',
                    opacity: 0.4,
                }}
            />
            {teacherData ? <TeacherHeader /> : <DashboardHeader />}
            {student && <ChallengeDialog isOpen={isChallengeDialogOpen} onOpenChange={setIsChallengeDialogOpen} student={student} opponent={opponentToChallenge} />}
            <AlertDialog open={!!activeDuelRequest} onOpenChange={(isOpen) => !isOpen && setActiveDuelRequest(null)}>
                <AlertDialogContent>
                    <AlertDialogHeader>
                        <AlertDialogTitle>A Challenger Appears!</AlertDialogTitle>
                        <AlertDialogDescription>
                            {activeDuelRequest?.challengerName} has challenged you to a friendly duel!
                            {activeDuelRequest?.cost > 0 && <strong> The entry fee is {activeDuelRequest.cost} Gold.</strong>}
                            <br/>
                            Do you accept?
                        </AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                        <AlertDialogCancel onClick={() => handleDuelRequestResponse(false)}>Decline</AlertDialogCancel>
                        <AlertDialogAction onClick={() => handleDuelRequestResponse(true)}>Accept</AlertDialogAction>
                    </AlertDialogFooter>
                </AlertDialogContent>
            </AlertDialog>
            <main className="flex-1 p-4 md:p-6 lg:p-8">
                <div className="grid grid-cols-1 lg:grid-cols-4 gap-6 max-w-7xl mx-auto">
                    <div className="lg:col-span-3 space-y-4">
                         <Button variant="outline" onClick={() => router.push(teacherData ? '/teacher/dashboard' : '/dashboard')}>
                            <ArrowLeft className="mr-2 h-4 w-4" /> Back to Dashboard
                        </Button>
                        {isCompanyChatActive && (
                            <div className="bg-primary/80 backdrop-blur-sm text-primary-foreground p-4 rounded-lg flex items-center gap-4">
                                {currentCompany?.logoUrl && (
                                    <Image src={currentCompany.logoUrl} alt={currentCompany.name} width={40} height={40} className="rounded-full border-2 border-white"/>
                                )}
                                <div>
                                    <h3 className="font-bold">Company Chat Active</h3>
                                    <p className="text-sm">{currentCompany ? `You are in a private channel with ${currentCompany.name}.` : "You can only see messages from your Guild Leader."}</p>
                                </div>
                            </div>
                        )}
                        <Card className="h-[75vh] flex flex-col bg-card/80 backdrop-blur-sm">
                            <CardHeader>
                                <CardTitle>The Guild Hall</CardTitle>
                                <CardDescription>A place for all guild members to communicate.</CardDescription>
                            </CardHeader>
                            <CardContent className="flex-grow overflow-hidden flex flex-col">
                                <ScrollArea className="flex-grow pr-4 -mr-4">
                                    <div className="space-y-4">
                                        {isLoading ? (
                                            <div className="flex-grow flex items-center justify-center">
                                                <Loader2 className="mx-auto h-8 w-8 animate-spin" />
                                            </div>
                                        ) : !isChatEnabled ? (
                                            <div className="flex-grow flex items-center justify-center">
                                                <Alert variant="destructive" className="max-w-md mx-auto">
                                                    <ShieldAlert className="h-4 w-4" />
                                                    <AlertTitle>Chat Disabled</AlertTitle>
                                                    <AlertDescription>The Guild Leader has currently disabled the Guild Hall chat.</AlertDescription>
                                                </Alert>
                                            </div>
                                        ) : filteredMessages.length === 0 ? (
                                            <p className="text-center text-muted-foreground">The hall is quiet... be the first to speak!</p>
                                        ) : (
                                            filteredMessages.map(msg => (
                                                <div key={msg.id} className="flex items-start gap-3">
                                                    <div className="w-8 h-8 rounded-full flex-shrink-0" style={getCompanyColor(msg.companyId)} />
                                                    <div className="flex-grow">
                                                        <div className="flex items-baseline gap-2">
                                                            <span className="font-bold">{msg.senderName}</span>
                                                            <span className="text-xs text-muted-foreground">
                                                                {msg.timestamp && <ClientOnlyTime date={new Date(msg.timestamp.seconds * 1000)} />}
                                                            </span>
                                                        </div>
                                                        <p className="whitespace-pre-wrap">{msg.text}</p>
                                                    </div>
                                                </div>
                                            ))
                                        )}
                                        <div ref={messagesEndRef} />
                                    </div>
                                </ScrollArea>
                                <form onSubmit={handleSendMessage} className="mt-4 flex gap-2 pt-4 border-t">
                                    <Textarea 
                                        value={newMessage}
                                        onChange={(e) => setNewMessage(e.target.value)}
                                        onKeyDown={handleKeyDown}
                                        placeholder="Send a message to the guild..."
                                        rows={1}
                                        disabled={isSending || !isChatEnabled}
                                    />
                                    <Button type="submit" disabled={isSending || !newMessage.trim() || !isChatEnabled}>
                                        {isSending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
                                    </Button>
                                </form>
                            </CardContent>
                        </Card>
                    </div>
                     <div className="lg:col-span-1 space-y-4">
                        {teacherData && (
                             <Card className="bg-card/80 backdrop-blur-sm sticky top-20">
                                <CardHeader>
                                    <CardTitle>Controls</CardTitle>
                                </CardHeader>
                                <CardContent className="space-y-4">
                                     <div className="flex items-center justify-between">
                                        <Label htmlFor="chat-enabled">Guild Chat</Label>
                                        <Switch
                                            id="chat-enabled"
                                            checked={isChatEnabled}
                                            onCheckedChange={(checked) => handleToggleSetting('isChatEnabled', checked)}
                                            disabled={isUpdatingSetting}
                                        />
                                    </div>
                                        <div className="flex items-center justify-between">
                                        <Label htmlFor="company-chat">Company Chat Only</Label>
                                        <Switch
                                            id="company-chat"
                                            checked={isCompanyChatActive}
                                            onCheckedChange={(checked) => handleToggleSetting('isCompanyChatActive', checked)}
                                            disabled={isUpdatingSetting || !isChatEnabled}
                                        />
                                    </div>
                                    <Button variant="secondary" onClick={handleDownloadChat} disabled={messages.length === 0} className="w-full">
                                        <Download className="mr-2 h-4 w-4" /> Download Transcript
                                    </Button>
                                    <AlertDialog open={isClearConfirmOpen} onOpenChange={setIsClearConfirmOpen}>
                                        <AlertDialogTrigger asChild>
                                            <Button variant="destructive" disabled={isClearing} className="w-full">
                                                <Trash2 className="mr-2 h-4 w-4" /> Clear History
                                            </Button>
                                        </AlertDialogTrigger>
                                            <AlertDialogContent>
                                            <AlertDialogHeader>
                                                <AlertDialogTitle>Are you sure?</AlertDialogTitle>
                                                <AlertDialogDescription>This will permanently delete the entire Guild Hall chat history. This action cannot be undone.</AlertDialogDescription>
                                            </AlertDialogHeader>
                                            <AlertDialogFooter>
                                                <AlertDialogCancel>Cancel</AlertDialogCancel>
                                                <AlertDialogAction onClick={handleClearChat} className="bg-destructive hover:bg-destructive/90">Clear History</AlertDialogAction>
                                            </AlertDialogFooter>
                                        </AlertDialogContent>
                                    </AlertDialog>
                                </CardContent>
                            </Card>
                        )}
                        <Card className="bg-card/80 backdrop-blur-sm sticky top-20">
                           <CardHeader>
                                <CardTitle className="flex items-center gap-2"><Users /> Heroes Present</CardTitle>
                            </CardHeader>
                            <CardContent>
                                <ScrollArea className="h-96">
                                <ul className="space-y-2">
                                    {presentUsers.map(p => (
                                        <li key={'uid' in p ? p.uid : p.id} className="flex justify-between items-center p-2 hover:bg-muted/50 rounded-md">
                                            <div className="flex items-center gap-2">
                                                 <div className="w-6 h-6 rounded-full" style={getCompanyColor('companyId' in p ? p.companyId : 'teacher')} />
                                                <span className="font-semibold">{'characterName' in p ? p.characterName : p.name}</span>
                                            </div>
                                             {student && 'uid' in p && p.uid !== student.uid && duelSettings?.isDuelsEnabled && (
                                                <TooltipProvider>
                                                    <Tooltip>
                                                        <TooltipTrigger asChild>
                                                            <Button size="icon" variant="ghost" className="h-8 w-8" onClick={() => handleChallengeStudent(p as Student)}>
                                                                <Swords className="h-4 w-4" />
                                                            </Button>
                                                        </TooltipTrigger>
                                                        <TooltipContent>
                                                            <p>Challenge {p.characterName} to a duel!</p>
                                                        </TooltipContent>
                                                    </Tooltip>
                                                </TooltipProvider>
                                            )}
                                        </li>
                                    ))}
                                </ul>
                                </ScrollArea>
                            </CardContent>
                        </Card>
                    </div>
                </div>
            </main>
        </div>
    );
}
