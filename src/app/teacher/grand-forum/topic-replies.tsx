
'use client';

import { useState, useEffect, useRef } from 'react';
import { collection, addDoc, query, orderBy, onSnapshot, serverTimestamp, updateDoc, doc, increment, deleteDoc } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import type { User } from 'firebase/auth';
import type { ForumTopic, ForumReply } from '@/lib/data';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { useToast } from '@/hooks/use-toast';
import { Loader2, Send, Edit, Trash2 } from 'lucide-react';
import { ClientOnlyTime } from '@/components/client-only-time';
import { Label } from '@/components/ui/label';
import { deleteGrandForumReply } from '@/ai/flows/manage-grand-forum';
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


interface TopicRepliesProps {
    topic: ForumTopic;
    user: User | null;
    teacherName: string;
}

const Reply = ({ reply, level, onReply, onEdit, onDelete, user }: {
    reply: ForumReply & { children: any[] },
    level: number,
    onReply: (parentId: string, content: string) => Promise<void>,
    onEdit: (replyId: string, newContent: string) => Promise<void>,
    onDelete: (replyId: string) => void,
    user: User | null,
}) => {
    const [showReplyBox, setShowReplyBox] = useState(false);
    const [replyContent, setReplyContent] = useState('');
    const [isReplying, setIsReplying] = useState(false);

    const [isEditing, setIsEditing] = useState(false);
    const [editedContent, setEditedContent] = useState(reply.content);
    const [isSavingEdit, setIsSavingEdit] = useState(false);

    const [isConfirmingDelete, setIsConfirmingDelete] = useState(false);

    const canEditOrDelete = user?.uid === reply.creatorUid;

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
    
    const handleDeleteConfirm = () => {
        onDelete(reply.id);
        setIsConfirmingDelete(false);
    }

    return (
        <>
            <AlertDialog open={isConfirmingDelete} onOpenChange={setIsConfirmingDelete}>
                <AlertDialogContent>
                    <AlertDialogHeader>
                        <AlertDialogTitle>Are you sure?</AlertDialogTitle>
                        <AlertDialogDescription>This will permanently delete your reply. This action cannot be undone.</AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                        <AlertDialogCancel>Cancel</AlertDialogCancel>
                        <AlertDialogAction onClick={handleDeleteConfirm} className="bg-destructive hover:bg-destructive/90">Delete</AlertDialogAction>
                    </AlertDialogFooter>
                </AlertDialogContent>
            </AlertDialog>

            <div style={{ marginLeft: `${level * 20}px` }} className="mt-4">
                <div className="p-3 rounded-lg bg-background/50">
                    <div className="flex justify-between items-start">
                        <div>
                            <p className="font-semibold text-sm">{reply.creatorName}</p>
                            <p className="text-xs text-muted-foreground">
                                {reply.createdAt ? <ClientOnlyTime date={new Date(reply.createdAt.seconds * 1000)} /> : 'Just now'}
                            </p>
                        </div>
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
                            {canEditOrDelete && (
                                <>
                                    <Button variant="ghost" size="icon" onClick={() => setIsEditing(true)}><Edit className="h-4 w-4"/></Button>
                                    <Button variant="ghost" size="icon" onClick={() => setIsConfirmingDelete(true)}><Trash2 className="h-4 w-4 text-destructive"/></Button>
                                </>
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
                    <Reply key={childReply.id} reply={childReply} level={level + 1} onReply={onReply} onEdit={onEdit} onDelete={onDelete} user={user} />
                ))}
            </div>
        </>
    )
}

export function GrandForumTopicReplies({ topic, user, teacherName }: TopicRepliesProps) {
    const { toast } = useToast();
    const [allReplies, setAllReplies] = useState<ForumReply[]>([]);
    const [isLoading, setIsLoading] = useState(true);

    useEffect(() => {
        const repliesRef = collection(db, 'grand_forum_topics', topic.id, 'replies');
        const q = query(repliesRef, orderBy('createdAt', 'asc'));

        const unsubscribe = onSnapshot(q, (snapshot) => {
            const fetchedReplies = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as ForumReply));
            setAllReplies(fetchedReplies);
            setIsLoading(false);
        });

        return () => unsubscribe();
    }, [topic.id]);

    const handleReply = async (parentId: string, content: string) => {
        if (!content.trim() || !user) return;
        try {
            const topicRef = doc(db, 'grand_forum_topics', topic.id);
            const repliesRef = collection(topicRef, 'replies');
            
            await addDoc(repliesRef, {
                parentId,
                content,
                creatorUid: user.uid,
                creatorName: teacherName,
                isTeacher: true,
                createdAt: serverTimestamp(),
            });

            await updateDoc(topicRef, {
                replyCount: increment(1),
                lastReplyAt: serverTimestamp()
            });
        } catch (error) {
            toast({ variant: 'destructive', title: 'Error', description: 'Could not post your reply.' });
        }
    };
    
    const handleEditReply = async (replyId: string, newContent: string) => {
        if (!newContent.trim()) {
            toast({ variant: 'destructive', title: 'Content cannot be empty.' });
            return;
        };
        try {
            const replyRef = doc(db, 'grand_forum_topics', topic.id, 'replies', replyId);
            await updateDoc(replyRef, { content: newContent });
            toast({ title: 'Reply Updated' });
        } catch (error) {
            console.error('Error updating reply:', error);
            toast({ variant: 'destructive', title: 'Update Failed' });
        }
    }
    
    const handleDeleteReply = async (replyId: string) => {
        try {
            const result = await deleteGrandForumReply(topic.id, replyId);
            if (result.success) {
                toast({ title: 'Reply Deleted' });
            } else {
                throw new Error(result.error);
            }
        } catch (error: any) {
            toast({ variant: 'destructive', title: 'Error', description: error.message });
        }
    }
        
    const threadedReplies = allReplies.reduce((acc, reply) => {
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
                    document.getElementById('main-reply-box')?.focus();
                }}>Reply to Topic</Button>
            </div>

            {isLoading ? (
                <Loader2 className="h-6 w-6 animate-spin mx-auto" />
            ) : topLevelReplies.length === 0 ? (
                <p className="text-sm text-muted-foreground text-center py-4">No replies yet. Be the first to respond!</p>
            ) : (
                <div className="space-y-3">
                    {topLevelReplies.map((reply: any) => (
                        <Reply key={reply.id} reply={reply} level={0} onReply={handleReply} onEdit={handleEditReply} onDelete={handleDeleteReply} user={user} />
                    ))}
                </div>
            )}
            <div className="pt-4 border-t">
                <ReplyForm parentId={topic.id} onReply={handleReply} />
            </div>
        </div>
    )
}

function ReplyForm({ parentId, onReply }: { parentId: string, onReply: (parentId: string, content: string) => void }) {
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
        </div>
    )
}
