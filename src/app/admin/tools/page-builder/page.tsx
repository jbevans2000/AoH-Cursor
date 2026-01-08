
'use client';

import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { collection, onSnapshot, doc, addDoc, updateDoc, deleteDoc, serverTimestamp, query, orderBy, getDoc } from 'firebase/firestore';
import { db, auth } from '@/lib/firebase';
import type { StaticPage } from '@/lib/data';

import { TeacherHeader } from '@/components/teacher/teacher-header';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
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
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { useToast } from '@/hooks/use-toast';
import { Skeleton } from '@/components/ui/skeleton';
import { ArrowLeft, PlusCircle, Edit, Trash2, Loader2, Save, Eye, FilePlus, Upload } from 'lucide-react';
import { Textarea } from '@/components/ui/textarea';
import Link from 'next/link';

function PageEditorDialog({
  isOpen,
  onOpenChange,
  page,
  onSave,
}: {
  isOpen: boolean;
  onOpenChange: (isOpen: boolean) => void;
  page: Partial<StaticPage> | null;
  onSave: (pageData: Partial<StaticPage>) => Promise<void>;
}) {
  const [formData, setFormData] = useState<Partial<StaticPage>>({});
  const [isSaving, setIsSaving] = useState(false);
  const { toast } = useToast();

  useEffect(() => {
    if (isOpen) {
      setFormData(page || { title: '', slug: '', content: '', isPublished: false, showPrintButton: false });
    }
  }, [isOpen, page]);

  const handleSave = async () => {
    setIsSaving(true);
    await onSave(formData);
    setIsSaving(false);
  };
  
  const handleFileChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (file) {
      if (file.type === "text/html") {
        const reader = new FileReader();
        reader.onload = (e) => {
          const content = e.target?.result as string;
          setFormData(prev => ({ ...prev, content }));
          toast({ title: "File Loaded", description: "The HTML content has been loaded into the editor." });
        };
        reader.onerror = () => {
          toast({ variant: 'destructive', title: 'Error', description: 'Failed to read the file.' });
        };
        reader.readAsText(file);
      } else {
        toast({ variant: 'destructive', title: 'Invalid File Type', description: 'Please upload an HTML file.' });
      }
    }
  };

  return (
    <Dialog open={isOpen} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-4xl h-[90vh] flex flex-col">
        <DialogHeader>
          <DialogTitle>{formData?.id ? 'Edit Page' : 'Create New Page'}</DialogTitle>
          <DialogDescription>
            Design the content and set the properties for your static page.
          </DialogDescription>
        </DialogHeader>
        <div className="flex-grow grid gap-4 py-4 overflow-y-auto pr-4">
          <div className="space-y-2">
            <Label htmlFor="title">Page Title</Label>
            <Input id="title" value={formData.title || ''} onChange={e => setFormData(prev => ({...prev, title: e.target.value}))} />
          </div>
          <div className="space-y-2">
            <Label htmlFor="slug">URL Path (Slug)</Label>
            <Input id="slug" value={formData.slug || ''} onChange={e => setFormData(prev => ({...prev, slug: e.target.value.toLowerCase().replace(/\s+/g, '-')}))} placeholder="e.g., about-us" />
            <p className="text-xs text-muted-foreground">The final URL will be /p/{formData.slug || 'your-path'}</p>
          </div>
          <div className="space-y-2">
            <Label htmlFor="html-upload">Upload HTML File</Label>
            <Input id="html-upload" type="file" accept=".html" onChange={handleFileChange} />
          </div>
          <div className="space-y-2 flex-grow flex flex-col">
             <Label htmlFor="content">Page Content (HTML)</Label>
             <Textarea 
                id="content"
                value={formData.content || ''}
                onChange={(e) => setFormData(prev => ({...prev, content: e.target.value}))}
                placeholder="Enter your HTML code here..."
                className="font-mono flex-grow"
             />
          </div>
        </div>
        <DialogFooter className="flex-col sm:flex-row sm:justify-between items-center pt-4 border-t">
          <div className="flex gap-4">
            <div className="flex items-center space-x-2">
                <Switch id="isPublished" checked={formData.isPublished} onCheckedChange={(checked) => setFormData(prev => ({...prev, isPublished: checked}))} />
                <Label htmlFor="isPublished">Published</Label>
            </div>
             <div className="flex items-center space-x-2">
                <Switch id="showPrintButton" checked={formData.showPrintButton} onCheckedChange={(checked) => setFormData(prev => ({...prev, showPrintButton: checked}))} />
                <Label htmlFor="showPrintButton">Show Print Button</Label>
            </div>
          </div>
          <div className="flex gap-2">
            <Button variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
            <Button onClick={handleSave} disabled={isSaving}>
              {isSaving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />}
              Save Page
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}


export default function PageBuilder() {
    const router = useRouter();
    const { toast } = useToast();
    const [user, setUser] = useState<User | null>(null);
    const [pages, setPages] = useState<StaticPage[]>([]);
    const [isLoading, setIsLoading] = useState(true);
    const [isEditorOpen, setIsEditorOpen] = useState(false);
    const [editingPage, setEditingPage] = useState<Partial<StaticPage> | null>(null);
    const [pageToDelete, setPageToDelete] = useState<StaticPage | null>(null);

    useEffect(() => {
        const unsubscribe = onAuthStateChanged(auth, async (currentUser) => {
            if (currentUser) {
                const adminRef = doc(db, 'admins', currentUser.uid);
                const adminSnap = await getDoc(adminRef);
                if (adminSnap.exists()) {
                    setUser(currentUser);
                } else {
                    router.push('/teacher/dashboard');
                }
            } else {
                router.push('/teacher/login');
            }
        });
        return () => unsubscribe();
    }, [router]);

    useEffect(() => {
        if (!user) return;
        
        const q = query(collection(db, 'staticPages'), orderBy('createdAt', 'desc'));
        const unsubscribe = onSnapshot(q, (snapshot) => {
            setPages(snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as StaticPage)));
            setIsLoading(false);
        }, (error) => {
            console.error("Error fetching pages:", error);
            toast({ variant: 'destructive', title: 'Error', description: 'Could not load page data.' });
            setIsLoading(false);
        });

        return () => unsubscribe();
    }, [user, toast]);

    const handleSavePage = async (pageData: Partial<StaticPage>) => {
        if (!pageData.title || !pageData.slug) {
            toast({ variant: 'destructive', title: 'Missing Fields', description: 'Page Title and URL Path are required.'});
            return;
        }

        try {
            if (pageData.id) {
                // Update existing page
                const pageRef = doc(db, 'staticPages', pageData.id);
                await updateDoc(pageRef, { ...pageData, updatedAt: serverTimestamp() });
                toast({ title: 'Page Updated' });
            } else {
                // Create new page
                await addDoc(collection(db, 'staticPages'), {
                    ...pageData,
                    createdAt: serverTimestamp(),
                    updatedAt: serverTimestamp(),
                });
                toast({ title: 'Page Created' });
            }
            setIsEditorOpen(false);
        } catch (error: any) {
            toast({ variant: 'destructive', title: 'Save Failed', description: error.message });
        }
    };
    
    const handleDeletePage = async () => {
        if (!pageToDelete) return;
        try {
            await deleteDoc(doc(db, 'staticPages', pageToDelete.id));
            toast({ title: 'Page Deleted' });
        } catch (error: any) {
            toast({ variant: 'destructive', title: 'Delete Failed', description: error.message });
        } finally {
            setPageToDelete(null);
        }
    };

    const handleOpenEditor = (page: Partial<StaticPage> | null = null) => {
        setEditingPage(page);
        setIsEditorOpen(true);
    };

    return (
        <>
            <PageEditorDialog isOpen={isEditorOpen} onOpenChange={setIsEditorOpen} page={editingPage} onSave={handleSavePage} />
            <AlertDialog open={!!pageToDelete} onOpenChange={() => setPageToDelete(null)}>
                <AlertDialogContent>
                    <AlertDialogHeader>
                        <AlertDialogTitle>Delete Page: "{pageToDelete?.title}"?</AlertDialogTitle>
                        <AlertDialogDescription>This action cannot be undone. The page will be permanently deleted.</AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                        <AlertDialogCancel>Cancel</AlertDialogCancel>
                        <AlertDialogAction onClick={handleDeletePage} className="bg-destructive hover:bg-destructive/90">Delete</AlertDialogAction>
                    </AlertDialogFooter>
                </AlertDialogContent>
            </AlertDialog>
            <div className="flex min-h-screen w-full flex-col bg-muted/40">
                <TeacherHeader />
                <main className="flex-1 p-4 md:p-6 lg:p-8">
                    <div className="w-full max-w-6xl mx-auto space-y-6">
                         <div className="flex justify-between items-center">
                             <Button variant="outline" onClick={() => router.push('/admin/dashboard')}>
                                <ArrowLeft className="mr-2 h-4 w-4" />
                                Back to Admin Dashboard
                            </Button>
                            <Button onClick={() => handleOpenEditor()}>
                                <PlusCircle className="mr-2 h-4 w-4" /> Create New Page
                            </Button>
                        </div>
                        <Card>
                             <CardHeader>
                                <CardTitle className="flex items-center gap-2"><FilePlus className="h-6 w-6"/> Static Page Builder</CardTitle>
                                <CardDescription>Create and manage public-facing informational pages.</CardDescription>
                            </CardHeader>
                            <CardContent>
                                {isLoading ? (
                                    <div className="space-y-2">
                                        <Skeleton className="h-12 w-full" />
                                        <Skeleton className="h-12 w-full" />
                                    </div>
                                ) : (
                                    <Table>
                                        <TableHeader>
                                            <TableRow>
                                                <TableHead>Title</TableHead>
                                                <TableHead>Path</TableHead>
                                                <TableHead>Status</TableHead>
                                                <TableHead className="text-right">Actions</TableHead>
                                            </TableRow>
                                        </TableHeader>
                                        <TableBody>
                                            {pages.length === 0 ? (
                                                <TableRow>
                                                    <TableCell colSpan={4} className="text-center text-muted-foreground">No pages created yet.</TableCell>
                                                </TableRow>
                                            ) : pages.map(page => (
                                                <TableRow key={page.id}>
                                                    <TableCell className="font-bold">{page.title}</TableCell>
                                                    <TableCell className="font-mono text-sm">/p/{page.slug}</TableCell>
                                                    <TableCell>{page.isPublished ? 'Published' : 'Draft'}</TableCell>
                                                    <TableCell className="text-right">
                                                        <div className="flex gap-2 justify-end">
                                                            <Link href={`/p/${page.slug}`} target="_blank">
                                                                <Button variant="outline" size="sm"><Eye className="mr-2 h-4 w-4"/>View</Button>
                                                            </Link>
                                                            <Button variant="outline" size="sm" onClick={() => handleOpenEditor(page)}><Edit className="mr-2 h-4 w-4"/>Edit</Button>
                                                            <Button variant="destructive" size="sm" onClick={() => setPageToDelete(page)}><Trash2 className="mr-2 h-4 w-4"/>Delete</Button>
                                                        </div>
                                                    </TableCell>
                                                </TableRow>
                                            ))}
                                        </TableBody>
                                    </Table>
                                )}
                            </CardContent>
                        </Card>
                    </div>
                </main>
            </div>
        </>
    );
}
