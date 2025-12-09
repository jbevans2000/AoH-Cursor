
'use client';

import { useState, useEffect, useRef } from 'react';
import { collection, addDoc, query, orderBy, onSnapshot, serverTimestamp, updateDoc, doc, increment, getDoc, deleteDoc } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import type { User } from 'firebase/auth';
import type { ForumTopic, ForumReply } from '@/lib/data';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { useToast } from '@/hooks/use-toast';
import { Loader2, Send, Check, X, CheckCircle } from 'lucide-react';
import { cn } from '@/lib/utils';
import { ClientOnlyTime } from '@/components/client-only-time';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';

interface TopicRepliesProps {
    teacherUid: string;
    topic: ForumTopic;
    user: User | null;
    isTeacher: boolean;
    characterName: string;
    requireApproval?: boolean;
}

export function TopicReplies({ teacherUid, topic, user, isTeacher, characterName, requireApproval }: TopicRepliesProps) {
    const { toast } = useToast();
    const [replies, setReplies] = useState<ForumReply[]>([]);
    const [newReply, setNewReply] = useState('');
    const [isLoading, setIsLoading] = useState(true);
    const [isReplying, setIsReplying] = useState(false);
    const [isProcessing, setIsProcessing] = useState<string | null>(null);
    const messagesEndRef = useRef<HTMLDivElement>(null);

    useEffect(() => {
        const repliesRef = collection(db, 'teachers', teacherUid, 'forumTopics', topic.id, 'replies');
        const q = query(repliesRef, orderBy('createdAt', 'asc'));

        const unsubscribe = onSnapshot(q, (snapshot) => {
            const allReplies = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as ForumReply));
            
            if (isTeacher) {
                setReplies(allReplies);
            } else {
                setReplies(allReplies.filter(reply => reply.isTeacher || reply.isApproved || reply.creatorUid === user?.uid));
            }
            setIsLoading(false);
        });

        return () => unsubscribe();
    }, [teacherUid, topic.id, isTeacher, user]);
    
    useEffect(() => {
        messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }, [replies]);

    const handleReply = async () => {
        if (!newReply.trim() || !user) return;
        setIsReplying(true);
        try {
            const topicRef = doc(db, 'teachers', teacherUid, 'forumTopics', topic.id);
            const repliesRef = collection(topicRef, 'replies');
            
            await addDoc(repliesRef, {
                content: newReply,
                creatorUid: user.uid,
                creatorName: characterName,
                isTeacher: isTeacher,
                createdAt: serverTimestamp(),
                isApproved: isTeacher || !requireApproval,
            });

            await updateDoc(topicRef, {
                replyCount: increment(1),
                lastReplyAt: serverTimestamp()
            });

            setNewReply('');
            if(!isTeacher && requireApproval) {
                toast({ title: 'Reply Submitted', description: 'Your reply is awaiting approval from the Guild Leader.' });
            }
        } catch (error) {
            toast({ variant: 'destructive', title: 'Error', description: 'Could not post your reply.' });
        } finally {
            setIsReplying(false);
        }
    };
    
    const handleReplyApproval = async (replyId: string, approve: boolean) => {
        if (!teacherUid || !topic.id) return;
        setIsProcessing(replyId);
        try {
            const replyRef = doc(db, 'teachers', teacherUid, 'forumTopics', topic.id, 'replies', replyId);
            if (approve) {
                await updateDoc(replyRef, { isApproved: true });
                toast({ title: 'Reply Approved' });
            } else {
                await deleteDoc(replyRef);
                toast({ title: 'Reply Denied' });
            }
        } catch (error) {
            console.error('Error handling reply approval:', error);
            toast({ variant: 'destructive', title: 'Action Failed' });
        } finally {
            setIsProcessing(null);
        }
    };

    return (
        <div className="space-y-4">
            {topic.content && (
                 <div className="p-4 border-b">
                    <p className="font-semibold">{topic.creatorName} {topic.isTeacher ? '(Guild Leader)' : ''} said:</p>
                    <p className="whitespace-pre-wrap mt-1">{topic.content}</p>
                </div>
            )}
            {isLoading ? (
                <Loader2 className="h-6 w-6 animate-spin mx-auto" />
            ) : replies.length === 0 && !topic.content ? (
                <p className="text-sm text-muted-foreground text-center py-4">No replies yet. Be the first to respond!</p>
            ) : (
                <div className="space-y-3">
                    {replies.map(reply => (
                         <div key={reply.id} className={cn("p-3 rounded-lg", reply.isTeacher ? "bg-primary/10" : "bg-background/50", !reply.isApproved && !reply.isTeacher && "border-2 border-dashed border-yellow-500")}>
                            <div className="flex justify-between items-start">
                                <div>
                                    <div className="font-semibold text-sm flex items-center gap-2">
                                      <span>{reply.creatorName} {reply.isTeacher && '(Guild Leader)'}</span>
                                      {!reply.isApproved && !reply.isTeacher && <span className="text-xs text-yellow-600 font-bold">(Pending)</span>}
                                      {reply.isApproved && !reply.isTeacher && reply.creatorUid === user?.uid && <CheckCircle className="h-4 w-4 text-green-500" title="Approved"/>}
                                    </div>
                                    <p className="text-xs text-muted-foreground">
                                        {reply.createdAt ? <ClientOnlyTime date={new Date(reply.createdAt.seconds * 1000)} /> : 'Just now'}
                                    </p>
                                </div>
                                {isTeacher && !reply.isApproved && !reply.isTeacher && (
                                     <div className="flex gap-1">
                                        <Button size="icon" className="h-7 w-7 bg-green-600 hover:bg-green-700" onClick={() => handleReplyApproval(reply.id, true)} disabled={isProcessing === reply.id}>
                                            {isProcessing === reply.id ? <Loader2 className="h-4 w-4 animate-spin"/> : <Check className="h-4 w-4" />}
                                        </Button>
                                        <Button size="icon" variant="destructive" className="h-7 w-7" onClick={() => handleReplyApproval(reply.id, false)} disabled={isProcessing === reply.id}>
                                            {isProcessing === reply.id ? <Loader2 className="h-4 w-4 animate-spin"/> : <X className="h-4 w-4" />}
                                        </Button>
                                    </div>
                                )}
                            </div>
                            <p className="whitespace-pre-wrap mt-1">{reply.content}</p>
                        </div>
                    ))}
                </div>
            )}
             <div ref={messagesEndRef} />
            <div className="pt-4 space-y-2">
                <Textarea 
                    value={newReply}
                    onChange={e => setNewReply(e.target.value)}
                    placeholder="Write a reply..."
                    disabled={isReplying}
                />
                <div className="flex justify-end">
                    <Button onClick={handleReply} disabled={isReplying || !newReply.trim()}>
                        {isReplying ? <Loader2 className="mr-2 h-4 w-4 animate-spin"/> : <Send className="mr-2 h-4 w-4"/>}
                        Post Reply
                    </Button>
                </div>
                 {requireApproval && !isTeacher && (
                    <Alert variant="default" className="text-sm">
                        <AlertDescription>
                            Your posts require approval from the Guild Leader and will not be visible to other students until approved.
                        </AlertDescription>
                    </Alert>
                )}
            </div>
        </div>
    )
}
