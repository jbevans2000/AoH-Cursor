
'use client';

import { useState, useEffect, useRef } from 'react';
import { collection, addDoc, query, orderBy, onSnapshot, serverTimestamp, updateDoc, doc, increment, getDoc, deleteDoc } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import type { User } from 'firebase/auth';
import type { ForumTopic, ForumReply } from '@/lib/data';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { useToast } from '@/hooks/use-toast';
import { Loader2, Send, Check, X, CornerDownRight, CheckCircle, Edit } from 'lucide-react';
import { cn } from '@/lib/utils';
import { ClientOnlyTime } from '@/components/client-only-time';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Label } from '@/components/ui/label';

interface TopicRepliesProps {
    teacherUid: string;
    topic: ForumTopic;
    user: User | null;
    isTeacher: boolean;
    characterName: string;
    requireApproval?: boolean;
}

const Reply = ({ reply, level, onReply, onApproval, isProcessing, isTeacher, user, requireApproval, onEdit }: {
    reply: ForumReply & { children: any[] },
    level: number,
    onReply: (parentId: string, content: string) => Promise<void>,
    onApproval: (replyId: string, approve: boolean) => void,
    onEdit: (replyId: string, newContent: string) => Promise<void>,
    isProcessing: string | null,
    isTeacher: boolean,
    user: User | null,
    requireApproval?: boolean,
}) => {
    const [showReplyBox, setShowReplyBox] = useState(false);
    const [replyContent, setReplyContent] = useState('');
    const [isReplying, setIsReplying] = useState(false);
    
    const [isEditing, setIsEditing] = useState(false);
    const [editedContent, setEditedContent] = useState(reply.content);
    const [isSavingEdit, setIsSavingEdit] = useState(false);

    const canEdit = isTeacher || user?.uid === reply.creatorUid;

    const handleReplySubmit = async () => {
        setIsReplying(true);
        await onReply(reply.id, replyContent);
        setIsReplying(false);
        setReplyContent('');
        setShowReplyBox(false);
    };

    const handleEditSave = async () => {
        setIsSavingEdit(true);
        await onEdit(reply.id, editedContent);
        setIsSavingEdit(false);
        setIsEditing(false);
    };

    return (
        <div style={{ marginLeft: `${level * 20}px` }} className="mt-4">
            <div className={cn("p-3 rounded-lg", reply.isTeacher ? "bg-primary/10" : "bg-background/50", !reply.isApproved && !reply.isTeacher && "border-2 border-dashed border-yellow-500")}>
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
                            <Button size="icon" className="h-7 w-7 bg-green-600 hover:bg-green-700" onClick={() => onApproval(reply.id, true)} disabled={isProcessing === reply.id}>
                                {isProcessing === reply.id ? <Loader2 className="h-4 w-4 animate-spin"/> : <Check className="h-4 w-4" />}
                            </Button>
                            <Button size="icon" variant="destructive" className="h-7 w-7" onClick={() => onApproval(reply.id, false)} disabled={isProcessing === reply.id}>
                                {isProcessing === reply.id ? <Loader2 className="h-4 w-4 animate-spin"/> : <X className="h-4 w-4" />}
                            </Button>
                        </div>
                    )}
                </div>
                {isEditing ? (
                    <div className="mt-2 space-y-2">
                        <Textarea value={editedContent} onChange={e => setEditedContent(e.target.value)} rows={3} />
                        <div className="flex justify-end gap-2">
                            <Button variant="ghost" size="sm" onClick={() => setIsEditing(false)}>Cancel</Button>
                            <Button size="sm" onClick={handleEditSave} disabled={isSavingEdit}>
                                {isSavingEdit ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : 'Save'}
                            </Button>
                        </div>
                    </div>
                ) : (
                     <p className="whitespace-pre-wrap mt-1">{reply.content}</p>
                )}

                {!isEditing && (
                    <div className="mt-2 flex gap-1">
                        <Button variant="ghost" size="sm" onClick={() => setShowReplyBox(!showReplyBox)}>Reply</Button>
                        {canEdit && (
                            <Button variant="ghost" size="sm" onClick={() => setIsEditing(true)}><Edit className="h-4 w-4"/></Button>
                        )}
                    </div>
                )}
                {showReplyBox && (
                    <div className="mt-2 space-y-2">
                        <Textarea
                            value={replyContent}
                            onChange={(e) => setReplyContent(e.target.value)}
                            placeholder={`Replying to ${reply.creatorName}...`}
                            disabled={isReplying}
                        />
                        <div className="flex justify-end gap-2">
                             <Button variant="ghost" size="sm" onClick={() => setShowReplyBox(false)}>Cancel</Button>
                             <Button size="sm" onClick={handleReplySubmit} disabled={isReplying || !replyContent.trim()}>
                                {isReplying ? <Loader2 className="mr-2 h-4 w-4 animate-spin"/> : <Send className="mr-2 h-4 w-4"/>}
                                Post
                            </Button>
                        </div>
                    </div>
                )}
            </div>
            {reply.children.map(childReply => (
                <Reply key={childReply.id} reply={childReply} level={level + 1} onReply={onReply} onApproval={onApproval} isProcessing={isProcessing} isTeacher={isTeacher} user={user} requireApproval={requireApproval} onEdit={onEdit} />
            ))}
        </div>
    )
}

export function TopicReplies({ teacherUid, topic, user, isTeacher, characterName, requireApproval }: TopicRepliesProps) {
    const { toast } = useToast();
    const [allReplies, setAllReplies] = useState<ForumReply[]>([]);
    const [isLoading, setIsLoading] = useState(true);
    const [isProcessing, setIsProcessing] = useState<string | null>(null);

    useEffect(() => {
        const repliesRef = collection(db, 'teachers', teacherUid, 'forumTopics', topic.id, 'replies');
        const q = query(repliesRef, orderBy('createdAt', 'asc'));

        const unsubscribe = onSnapshot(q, (snapshot) => {
            const fetchedReplies = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as ForumReply));
            setAllReplies(fetchedReplies);
            setIsLoading(false);
        });

        return () => unsubscribe();
    }, [teacherUid, topic.id]);

    const handleReply = async (parentId: string, content: string) => {
        if (!content.trim() || !user) return;
        try {
            const topicRef = doc(db, 'teachers', teacherUid, 'forumTopics', topic.id);
            const repliesRef = collection(topicRef, 'replies');
            
            await addDoc(repliesRef, {
                parentId,
                content,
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

            if(!isTeacher && requireApproval) {
                toast({ title: 'Reply Submitted', description: 'Your reply is awaiting approval from the Guild Leader.' });
            }
        } catch (error) {
            toast({ variant: 'destructive', title: 'Error', description: 'Could not post your reply.' });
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

    const handleEditReply = async (replyId: string, newContent: string) => {
        if (!teacherUid || !topic.id || !newContent.trim()) {
             toast({ variant: 'destructive', title: 'Content cannot be empty.' });
            return;
        };
        try {
            const replyRef = doc(db, 'teachers', teacherUid, 'forumTopics', topic.id, 'replies', replyId);
            await updateDoc(replyRef, { content: newContent });
            toast({ title: 'Reply Updated' });
        } catch (error) {
            console.error('Error updating reply:', error);
            toast({ variant: 'destructive', title: 'Update Failed' });
        }
    }
    
    const visibleReplies = isTeacher
        ? allReplies
        : allReplies.filter(reply => reply.isTeacher || reply.isApproved || reply.creatorUid === user?.uid);
        
    const threadedReplies = visibleReplies.reduce((acc, reply) => {
        (acc as any)[reply.id] = { ...reply, children: [] };
        if (reply.parentId && (acc as any)[reply.parentId]) {
            (acc as any)[reply.parentId].children.push((acc as any)[reply.id]);
        }
        return acc;
    }, {});
    
    const topLevelReplies = Object.values(threadedReplies).filter((reply: any) => reply.parentId === topic.id);

    return (
        <div className="space-y-4">
            <div className="p-4 rounded-lg bg-blue-50 dark:bg-blue-900/30 border border-blue-200 dark:border-blue-700">
                <p className="whitespace-pre-wrap mt-1 text-lg">{topic.content}</p>
                <Button variant="link" className="p-0 h-auto mt-2 text-xs" onClick={() => {
                    const mainReplyBox = document.getElementById('main-reply-box');
                    mainReplyBox?.focus();
                }}>Reply to Topic</Button>
            </div>

            {isLoading ? (
                <Loader2 className="h-6 w-6 animate-spin mx-auto" />
            ) : topLevelReplies.length === 0 ? (
                <p className="text-sm text-muted-foreground text-center py-4">No replies yet. Be the first to respond!</p>
            ) : (
                <div className="space-y-3">
                    {topLevelReplies.map((reply: any) => (
                        <Reply key={reply.id} reply={reply} level={0} onReply={handleReply} onApproval={handleReplyApproval} isProcessing={isProcessing} isTeacher={isTeacher} user={user} requireApproval={requireApproval} onEdit={handleEditReply} />
                    ))}
                </div>
            )}
            <div className="pt-4 border-t">
                <ReplyForm parentId={topic.id} onReply={handleReply} requireApproval={requireApproval} isTeacher={isTeacher} />
            </div>
        </div>
    )
}


function ReplyForm({ parentId, onReply, requireApproval, isTeacher }: { parentId: string, onReply: (parentId: string, content: string) => void, requireApproval?: boolean, isTeacher: boolean }) {
    const [content, setContent] = useState('');
    const [isReplying, setIsReplying] = useState(false);

    const handleSubmit = async () => {
        setIsReplying(true);
        await onReply(parentId, content);
        setIsReplying(false);
        setContent('');
    }

    return (
         <div className="space-y-2">
            <Label htmlFor="main-reply-box" className="font-semibold">Your Reply</Label>
            <Textarea 
                id="main-reply-box"
                value={content}
                onChange={e => setContent(e.target.value)}
                placeholder="Write a reply to the main topic..."
                disabled={isReplying}
            />
            <div className="flex justify-end">
                <Button onClick={handleSubmit} disabled={isReplying || !content.trim()}>
                    {isReplying ? <Loader2 className="mr-2 h-4 w-4 animate-spin"/> : <Send className="mr-2 h-4 w-4"/>}
                    Post Reply
                </Button>
            </div>
             {requireApproval && !isTeacher && (
                <Alert variant="default" className="text-sm">
                    <AlertDescription>
                        Your reply requires approval from the Guild Leader and will not be visible to other students until approved.
                    </AlertDescription>
                </Alert>
            )}
        </div>
    )
}
