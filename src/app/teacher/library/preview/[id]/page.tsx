

'use client';

import { useState, useEffect } from 'react';
import { useRouter, useParams, useSearchParams } from 'next/navigation';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { collection, query, where, doc, getDoc, getDocs } from 'firebase/firestore';
import { db, auth } from '@/lib/firebase';
import type { LibraryHub, LibraryChapter, PendingLibraryHubSubmission } from '@/lib/quests';
import { TeacherHeader } from '@/components/teacher/teacher-header';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle, CardFooter } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { ArrowLeft, BookOpen, Loader2, CheckCircle, XCircle } from 'lucide-react';
import { useToast } from '@/hooks/use-toast';
import { Avatar, AvatarImage, AvatarFallback } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from '@/components/ui/accordion';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Separator } from '@/components/ui/separator';
import { approveHubSubmission, rejectHubSubmission } from '@/ai/flows/manage-library-submissions';
import { sanitizeHtml } from '@/lib/sanitize';
import { Textarea } from '@/components/ui/textarea';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from '@/components/ui/dialog';

const ContentRenderer = ({ htmlContent }: { htmlContent: string }) => {
    const [textPart, setTextPart] = useState('');
    const [videoParts, setVideoParts] = useState<string[]>([]);

    useEffect(() => {
        const tempDiv = document.createElement('div');
        tempDiv.innerHTML = htmlContent;

        const iframes = Array.from(tempDiv.getElementsByTagName('iframe'));
        const videos = iframes.map(iframe => {
            iframe.classList.add('w-full', 'h-full', 'rounded-lg', 'aspect-video');
            const wrapper = document.createElement('div');
            wrapper.className = 'mt-4';
            wrapper.appendChild(iframe.cloneNode(true));
            return wrapper.innerHTML;
        });
        
        iframes.forEach(iframe => iframe.parentNode?.removeChild(iframe));

        setTextPart(tempDiv.innerHTML);
        setVideoParts(videos);
    }, [htmlContent]);

    return (
        <div>
            <div className="prose dark:prose-invert max-w-none" dangerouslySetInnerHTML={{ __html: sanitizeHtml(textPart) }} />
            {videoParts.length > 0 && (
                <div className="mt-6 space-y-4">
                    <Separator />
                    <h4 className="font-bold text-lg">Embedded Videos</h4>
                    {videoParts.map((videoHtml, index) => (
                        <div key={index} dangerouslySetInnerHTML={{ __html: sanitizeHtml(videoHtml) }} />
                    ))}
                </div>
            )}
        </div>
    );
};


export default function LibraryPreviewPage() {
    const router = useRouter();
    const params = useParams();
    const searchParams = useSearchParams();
    const hubId = params.id as string;
    const isReviewMode = searchParams.get('review') === 'true';
    const { toast } = useToast();
    
    const [user, setUser] = useState<User | null>(null);
    const [isAdmin, setIsAdmin] = useState(false);
    const [hub, setHub] = useState<LibraryHub | PendingLibraryHubSubmission | null>(null);
    const [chapters, setChapters] = useState<LibraryChapter[]>([]);
    const [isLoading, setIsLoading] = useState(true);

    const [isRejecting, setIsRejecting] = useState(false);
    const [rejectionMessage, setRejectionMessage] = useState('');
    const [isRejectionDialogOpen, setIsRejectionDialogOpen] = useState(false);
    const [isApproving, setIsApproving] = useState(false);

    useEffect(() => {
        const unsubscribe = onAuthStateChanged(auth, async (currentUser) => {
            if (currentUser) {
                setUser(currentUser);
                const adminRef = doc(db, 'admins', currentUser.uid);
                const adminSnap = await getDoc(adminRef);
                setIsAdmin(adminSnap.exists());
            } else {
                router.push('/teacher/login');
            }
        });
        return () => unsubscribe();
    }, [router]);

    useEffect(() => {
        if (!hubId || !user) return;
        
        const fetchHubAndChapters = async () => {
            setIsLoading(true);
            try {
                const collectionName = isReviewMode ? 'pending_library_hubs' : 'library_hubs';
                const hubRef = doc(db, collectionName, hubId);
                const hubSnap = await getDoc(hubRef);

                if (hubSnap.exists()) {
                    const hubData = { id: hubSnap.id, ...hubSnap.data() } as LibraryHub | PendingLibraryHubSubmission;
                    setHub(hubData);
                    
                    if ('chapters' in hubData) { // Pending submission
                        setChapters(hubData.chapters as LibraryChapter[]);
                    } else { // Approved library hub
                        const chaptersQuery = query(collection(db, 'library_chapters'), where('libraryHubId', '==', hubId));
                        const chaptersSnap = await getDocs(chaptersQuery);
                        const chaptersData = chaptersSnap.docs
                            .map(doc => ({ id: doc.id, ...doc.data() } as LibraryChapter))
                            .sort((a,b) => a.chapterNumber - b.chapterNumber);
                        setChapters(chaptersData);
                    }
                } else {
                    toast({ variant: 'destructive', title: 'Not Found', description: 'This shared quest could not be found.' });
                    router.push(isReviewMode ? '/admin/dashboard' : '/teacher/library');
                }
            } catch (error) {
                console.error("Error fetching library content:", error);
                toast({ variant: 'destructive', title: 'Error', description: 'Could not load preview.' });
            } finally {
                setIsLoading(false);
            }
        };

        fetchHubAndChapters();
    }, [hubId, user, isReviewMode, router, toast]);

    const handleApprove = async () => {
        if (!isReviewMode || !hub) return;
        setIsApproving(true);
        try {
            const result = await approveHubSubmission({ submissionId: hub.id });
            if (result.success) {
                toast({ title: 'Submission Approved', description: result.message });
                router.push('/admin/dashboard');
            } else {
                throw new Error(result.error);
            }
        } catch (error: any) {
            toast({ variant: 'destructive', title: 'Approval Failed', description: error.message });
        } finally {
            setIsApproving(false);
        }
    };
    
    const handleReject = async () => {
        if (!isReviewMode || !hub) return;
        setIsRejecting(true);
        try {
            const result = await rejectHubSubmission({ submissionId: hub.id, feedbackMessage: rejectionMessage });
            if (result.success) {
                toast({ title: 'Submission Rejected' });
                router.push('/admin/dashboard');
            } else {
                throw new Error(result.error);
            }
        } catch (error: any) {
            toast({ variant: 'destructive', title: 'Rejection Failed', description: error.message });
        } finally {
            setIsRejecting(false);
            setIsRejectionDialogOpen(false);
            setRejectionMessage('');
        }
    }


    if (isLoading || !hub) {
        return (
            <div className="flex min-h-screen w-full flex-col bg-muted/40">
                <TeacherHeader />
                <main className="flex-1 p-4 md:p-6 lg:p-8">
                    <div className="max-w-3xl mx-auto space-y-6">
                        <Skeleton className="h-10 w-48" />
                        <Skeleton className="h-64 w-full" />
                    </div>
                </main>
            </div>
        )
    }

    const returnPath = isReviewMode ? '/admin/dashboard' : '/teacher/library';

    return (
        <>
        <Dialog open={isRejectionDialogOpen} onOpenChange={setIsRejectionDialogOpen}>
            <DialogContent>
                <DialogHeader>
                    <DialogTitle>Reject Submission?</DialogTitle>
                    <DialogDescription>
                        You can optionally provide feedback to the teacher explaining why the submission was rejected.
                    </DialogDescription>
                </DialogHeader>
                <div className="py-4">
                    <Textarea 
                        value={rejectionMessage}
                        onChange={(e) => setRejectionMessage(e.target.value)}
                        placeholder="e.g., Please fix the typos in Chapter 2 before resubmitting."
                    />
                </div>
                <DialogFooter>
                    <Button variant="outline" onClick={() => setIsRejectionDialogOpen(false)}>Cancel</Button>
                    <Button variant="destructive" onClick={handleReject} disabled={isRejecting}>
                        {isRejecting ? <Loader2 className="mr-2 h-4 w-4 animate-spin"/> : null}
                        Reject Submission
                    </Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>

         <div className="relative flex flex-col min-h-screen">
            <div 
                className="absolute inset-0 -z-10"
                style={{
                    backgroundImage: `url('https://firebasestorage.googleapis.com/v0/b/academy-heroes-mziuf.firebasestorage.app/o/Web%20Backgrounds%2FArchives.jpg?alt=media&token=1bbfbdcd-fb4a-4139-9a8d-44603c19a86c')`,
                    backgroundSize: 'cover',
                    backgroundPosition: 'center',
                    backgroundAttachment: 'fixed',
                }}
            />
            <TeacherHeader />
            <main className="flex-1 p-4 md:p-6 lg:p-8">
                <div className="max-w-3xl mx-auto space-y-6">
                     <Button variant="outline" onClick={() => router.push(returnPath)} className="bg-background/80">
                        <ArrowLeft className="mr-2 h-4 w-4" /> 
                        {isReviewMode ? 'Back to Admin Dashboard' : 'Back to Royal Library'}
                    </Button>
                    {isReviewMode && (
                        <Card className="bg-yellow-100 dark:bg-yellow-900/50 border-yellow-500">
                             <CardHeader>
                                <CardTitle>Admin Review Mode</CardTitle>
                                <CardDescription>You are previewing a submission to the Royal Library.</CardDescription>
                            </CardHeader>
                            <CardContent className="flex justify-end gap-4">
                                 <Button variant="destructive" onClick={() => setIsRejectionDialogOpen(true)} disabled={isRejecting || isApproving}>
                                    <XCircle className="mr-2 h-4 w-4" /> Reject Submission
                                </Button>
                                <Button className="bg-green-600 hover:bg-green-700" onClick={handleApprove} disabled={isRejecting || isApproving}>
                                    {isApproving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <CheckCircle className="mr-2 h-4 w-4" />}
                                    Approve for Library
                                </Button>
                            </CardContent>
                        </Card>
                    )}
                    <Card className="bg-card/90">
                        <CardHeader>
                            <div className="flex justify-between items-start">
                                <div>
                                    <CardTitle className="text-3xl">{hub.name}</CardTitle>
                                    <CardDescription>By {hub.originalTeacherName}</CardDescription>
                                </div>
                                <Avatar className="h-16 w-16">
                                    <AvatarImage src={hub.originalTeacherAvatarUrl} alt={hub.originalTeacherName} />
                                    <AvatarFallback>{hub.originalTeacherName?.charAt(0) || '?'}</AvatarFallback>
                                </Avatar>
                            </div>
                            <div className="flex flex-wrap gap-2 pt-2">
                                {hub.gradeLevels.map(grade => <Badge key={grade}>{grade}</Badge>)}
                                <Badge variant="secondary">{hub.subject}</Badge>
                                {(hub.tags || []).map(tag => <Badge key={tag} variant="outline">{tag}</Badge>)}
                            </div>
                        </CardHeader>
                        <CardContent>
                            <p className="text-muted-foreground">{hub.description}</p>
                        </CardContent>
                    </Card>

                    <Card className="bg-card/90">
                        <CardHeader>
                            <CardTitle>Chapters in this Hub ({chapters.length})</CardTitle>
                        </CardHeader>
                        <CardContent>
                             <Accordion type="single" collapsible className="w-full">
                                {chapters.length > 0 ? (
                                    chapters.map(chapter => (
                                        <AccordionItem key={chapter.id} value={chapter.id || chapter.title}>
                                            <AccordionTrigger className="text-lg hover:no-underline">
                                                Chapter {chapter.chapterNumber}: {chapter.title}
                                            </AccordionTrigger>
                                            <AccordionContent>
                                                <Tabs defaultValue="story" className="w-full">
                                                    <TabsList className="grid w-full grid-cols-2">
                                                        <TabsTrigger value="story">Story</TabsTrigger>
                                                        <TabsTrigger value="lesson">Lesson</TabsTrigger>
                                                    </TabsList>
                                                    <TabsContent value="story" className="mt-4 p-4 border rounded-md bg-secondary/30">
                                                        <ContentRenderer htmlContent={chapter.storyContent || ''} />
                                                        {chapter.storyAdditionalContent && (
                                                            <>
                                                                <Separator className="my-4" />
                                                                <ContentRenderer htmlContent={chapter.storyAdditionalContent} />
                                                            </>
                                                        )}
                                                    </TabsContent>
                                                    <TabsContent value="lesson" className="mt-4 p-4 border rounded-md bg-secondary/30">
                                                        {chapter.lessonParts && chapter.lessonParts.length > 0 ? (
                                                            chapter.lessonParts.map((part, index) => (
                                                                <div key={part.id}>
                                                                    {index > 0 && <Separator className="my-4" />}
                                                                    <ContentRenderer htmlContent={part.content} />
                                                                </div>
                                                            ))
                                                        ) : (
                                                            <p className="text-muted-foreground">No lesson content for this chapter.</p>
                                                        )}
                                                    </TabsContent>
                                                </Tabs>
                                            </AccordionContent>
                                        </AccordionItem>
                                    ))
                                ) : (
                                    <p className="text-muted-foreground text-center">No chapters were found for this hub.</p>
                                )}
                            </Accordion>
                        </CardContent>
                    </Card>
                </div>
            </main>
        </div>
        </>
    );
}
