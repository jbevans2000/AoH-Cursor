
'use client';

import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { collection, addDoc, serverTimestamp, getDoc, doc } from 'firebase/firestore';
import { db, auth } from '@/lib/firebase';
import type { Teacher } from '@/lib/data';

import { TeacherHeader } from '@/components/teacher/teacher-header';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle, CardDescription, CardFooter } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { useToast } from '@/hooks/use-toast';
import { Loader2, ArrowLeft, Send } from 'lucide-react';

export default function NewTeacherTopicPage() {
    const router = useRouter();
    const { toast } = useToast();
    const [user, setUser] = useState<User | null>(null);
    const [teacherData, setTeacherData] = useState<Teacher | null>(null);
    const [mainTeacherUid, setMainTeacherUid] = useState<string | null>(null);
    const [title, setTitle] = useState('');
    const [content, setContent] = useState('');
    const [isLoading, setIsLoading] = useState(false);

    useEffect(() => {
        const unsubscribe = onAuthStateChanged(auth, async (currentUser) => {
            if (currentUser) {
                setUser(currentUser);
                const teacherDocRef = doc(db, 'teachers', currentUser.uid);
                const teacherDocSnap = await getDoc(teacherDocRef);
                if (teacherDocSnap.exists()) {
                    const data = teacherDocSnap.data() as Teacher;
                    setTeacherData(data);
                    if (data.accountType === 'co-teacher' && data.mainTeacherUid) {
                        setMainTeacherUid(data.mainTeacherUid);
                    } else {
                        setMainTeacherUid(currentUser.uid);
                    }
                } else {
                     router.push('/teacher/login');
                }
            } else {
                router.push('/teacher/login');
            }
        });
        return () => unsubscribe();
    }, [router]);

    const handleSave = async () => {
        if (!mainTeacherUid || !user || !teacherData || !title.trim()) {
            toast({ variant: 'destructive', title: 'Missing Information', description: 'A title is required to create a topic.' });
            return;
        }

        setIsLoading(true);
        try {
            const topicsRef = collection(db, 'teachers', mainTeacherUid, 'forumTopics');
            await addDoc(topicsRef, {
                title,
                content,
                creatorUid: user.uid,
                creatorName: teacherData.characterName || teacherData.name,
                isTeacher: true,
                createdAt: serverTimestamp(),
                lastReplyAt: serverTimestamp(),
                replyCount: 0,
            });
            toast({ title: 'Topic Created!', description: 'Your new topic has been posted in the Hall of Whispers.' });
            router.push('/teacher/forum');
        } catch (error: any) {
            toast({ variant: 'destructive', title: 'Error', description: 'Could not create the topic.' });
            console.error("Error creating topic:", error);
        } finally {
            setIsLoading(false);
        }
    };

    return (
         <div 
            className="relative flex min-h-screen w-full flex-col"
        >
            <div 
                className="absolute inset-0 -z-10"
                style={{
                    backgroundImage: `url('https://firebasestorage.googleapis.com/v0/b/academy-heroes-mziuf.firebasestorage.app/o/Web%20Backgrounds%2FHallof%20Whispers.png?alt=media&token=bc37b9b7-8b04-4191-b917-3a89ae1d1fe6')`,
                    backgroundSize: 'cover',
                    backgroundPosition: 'center',
                    backgroundAttachment: 'fixed',
                }}
            />
            <div className="absolute inset-0 -z-10 bg-black/25" />
            <TeacherHeader />
            <main className="flex-1 p-4 md:p-6 lg:p-8">
                <div className="max-w-2xl mx-auto space-y-6">
                    <Button variant="outline" onClick={() => router.push('/teacher/forum')} className="bg-background/80">
                        <ArrowLeft className="mr-2 h-4 w-4" /> Back to The Hall of Whispers
                    </Button>
                    <Card className="bg-card/80 backdrop-blur-sm">
                        <CardHeader>
                            <CardTitle>Create a New Topic</CardTitle>
                            <CardDescription>Start a new discussion for your guild.</CardDescription>
                        </CardHeader>
                        <CardContent className="space-y-4">
                            <div className="space-y-2">
                                <Label htmlFor="title">Topic Title</Label>
                                <Input 
                                    id="title" 
                                    value={title} 
                                    onChange={(e) => setTitle(e.target.value)} 
                                    placeholder="What is your topic about?"
                                />
                            </div>
                            <div className="space-y-2">
                                <Label htmlFor="content">Content (Optional)</Label>
                                <Textarea 
                                    id="content" 
                                    value={content} 
                                    onChange={(e) => setContent(e.target.value)}
                                    placeholder="Add more details, questions, or context here..."
                                    rows={8}
                                />
                            </div>
                        </CardContent>
                        <CardFooter className="flex justify-end">
                            <Button onClick={handleSave} disabled={isLoading || !title.trim()}>
                                {isLoading ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Send className="mr-2 h-4 w-4" />}
                                Post Topic
                            </Button>
                        </CardFooter>
                    </Card>
                </div>
            </main>
        </div>
    );
}
