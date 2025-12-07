
'use client';

import { useState, useEffect, useRef } from 'react';
import { useRouter } from 'next/navigation';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { collection, onSnapshot, query, orderBy, doc, getDoc } from 'firebase/firestore';
import { db, auth } from '@/lib/firebase';
import { TeacherHeader } from '@/components/teacher/teacher-header';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Textarea } from '@/components/ui/textarea';
import { ScrollArea } from '@/components/ui/scroll-area';
import { useToast } from '@/hooks/use-toast';
import { Loader2, Send, ArrowLeft, Users } from 'lucide-react';
import { sendGuildHallMessage } from '@/ai/flows/manage-messages';
import { cn } from '@/lib/utils';
import { ClientOnlyTime } from '@/components/client-only-time';
import type { Company, Student, Teacher } from '@/lib/data';
import { updatePresence } from '@/lib/presence';
import Image from 'next/image';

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
    const [teacherData, setTeacherData] = useState<Teacher | null>(null);
    const [messages, setMessages] = useState<GuildHallMessage[]>([]);
    const [newMessage, setNewMessage] = useState('');
    const [isSending, setIsSending] = useState(false);
    const [isLoading, setIsLoading] = useState(true);
    const messagesEndRef = useRef<HTMLDivElement>(null);
    const [companies, setCompanies] = useState<Company[]>([]);
    const [allStudents, setAllStudents] = useState<Student[]>([]);
    const [presentUsers, setPresentUsers] = useState<(Student | Teacher)[]>([]);

    useEffect(() => {
        const unsubscribe = onAuthStateChanged(auth, async (currentUser) => {
            if (currentUser) {
                setUser(currentUser);
                const teacherDocRef = doc(db, 'teachers', currentUser.uid);
                const teacherDocSnap = await getDoc(teacherDocRef);
                if (teacherDocSnap.exists()) {
                    setTeacherData({ id: teacherDocSnap.id, ...teacherDocSnap.data() } as Teacher);
                }
            } else {
                router.push('/teacher/login');
            }
        });
        return () => unsubscribe();
    }, [router]);

    // This effect handles setting the presence status when the user enters/leaves the page.
    useEffect(() => {
        if (!teacherData || !user) return;

        updatePresence(user.uid, user.uid, 'In the Guild Hall');

        const handleBeforeUnload = () => updatePresence(user.uid, user.uid, 'offline');
        window.addEventListener('beforeunload', handleBeforeUnload);

        return () => {
            updatePresence(user.uid, user.uid, 'online');
            window.removeEventListener('beforeunload', handleBeforeUnload);
        };
    }, [teacherData, user]);

    useEffect(() => {
        if (!user) return;
        setIsLoading(true);

        const unsubs: (() => void)[] = [];

        const studentsQuery = query(collection(db, 'teachers', user.uid, 'students'));
        unsubs.push(onSnapshot(studentsQuery, (studentsSnapshot) => {
            const studentsData = studentsSnapshot.docs.map(s => ({ uid: s.id, ...s.data() } as Student));
            setAllStudents(studentsData);

            const presenceRef = doc(db, 'teachers', user.uid, 'presence', 'online');
            const unsubPresence = onSnapshot(presenceRef, (presenceSnap) => {
                const presenceData = presenceSnap.exists() ? presenceSnap.data().onlineStatus || {} : {};
                const userUidsInHall = Object.keys(presenceData).filter(uid => presenceData[uid]?.status === 'In the Guild Hall');
                
                const presentUsersData: (Student | Teacher)[] = [];
                for (const uid of userUidsInHall) {
                    const student = studentsData.find(s => s.uid === uid);
                    if (student) {
                        presentUsersData.push(student);
                    } else if (teacherData && teacherData.id === uid) {
                        presentUsersData.push(teacherData);
                    }
                }
                setPresentUsers(presentUsersData);
            });
            unsubs.push(unsubPresence);
        }));

        const companiesQuery = query(collection(db, 'teachers', user.uid, 'companies'));
        unsubs.push(onSnapshot(companiesQuery, (snapshot) => {
            setCompanies(snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as Company)));
        }));

        const messagesQuery = query(collection(db, 'teachers', user.uid, 'guildHallMessages'), orderBy('timestamp', 'asc'));
        unsubs.push(onSnapshot(messagesQuery, (snapshot) => {
            setMessages(snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as GuildHallMessage)));
            setIsLoading(false);
        }));

        return () => unsubs.forEach(unsub => unsub());

    }, [user, teacherData]);

    const scrollToBottom = () => {
        messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    };

    useEffect(scrollToBottom, [messages]);
    
    const handleSendMessage = async (e?: React.FormEvent) => {
        e?.preventDefault();
        if (!newMessage.trim() || !user || !teacherData) return;
        
        setIsSending(true);
        try {
            await sendGuildHallMessage({
                teacherUid: user.uid,
                senderUid: user.uid,
                senderName: teacherData.characterName || teacherData.name,
                text: newMessage,
                isTeacher: true,
                companyId: 'teacher' // Special ID for teachers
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
    
    const getCompanyColor = (companyId?: string): React.CSSProperties => {
        if (companyId === 'teacher') return { backgroundColor: 'black' };
        if (!companyId) return { backgroundColor: 'gray' };
        const company = companies.find(c => c.id === companyId);
        return company?.color ? { backgroundColor: company.color } : {};
    };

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
            <TeacherHeader />
            <main className="flex-1 p-4 md:p-6 lg:p-8">
                <div className="grid grid-cols-1 lg:grid-cols-4 gap-6 max-w-7xl mx-auto">
                    <div className="lg:col-span-3 space-y-4">
                        <Button variant="outline" onClick={() => router.push('/teacher/dashboard')}>
                            <ArrowLeft className="mr-2 h-4 w-4" /> Back to Podium
                        </Button>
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
                                        ) : messages.length === 0 ? (
                                            <p className="text-center text-muted-foreground">The hall is quiet... be the first to speak!</p>
                                        ) : (
                                            messages.map(msg => (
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
                                        disabled={isSending}
                                    />
                                    <Button type="submit" disabled={isSending || !newMessage.trim()}>
                                        {isSending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
                                    </Button>
                                </form>
                            </CardContent>
                        </Card>
                    </div>
                     <div className="lg:col-span-1 space-y-4">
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
