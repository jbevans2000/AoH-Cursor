
'use client';

import { useState, useEffect, useMemo } from 'react';
import { useRouter } from 'next/navigation';
import { TeacherHeader } from '@/components/teacher/teacher-header';
import { Button, buttonVariants } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Card, CardContent, CardDescription, CardHeader, CardTitle, CardFooter } from '@/components/ui/card';
import { Textarea } from '@/components/ui/textarea';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import { ArrowLeft, PlusCircle, Trash2, Edit, Loader2, Save, Sparkles, Upload, Dna, Settings, ShieldAlert, Star, Coins, Music, RefreshCcw, X } from 'lucide-react';
import { useToast } from '@/hooks/use-toast';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { auth, db, app } from '@/lib/firebase';
import { getStorage, ref, uploadBytes, getDownloadURL } from 'firebase/storage';
import { v4 as uuidv4 } from 'uuid';
import { collection, onSnapshot, query, where, orderBy, doc, getDoc, addDoc, updateDoc, deleteDoc, writeBatch } from 'firebase/firestore';
import type { PatrolQuestion, PatrolSettings, PatrolSection } from '@/lib/patrols';
import { 
    getPatrolSettings, 
    updatePatrolSettings, 
    addPatrolQuestion, 
    updatePatrolQuestion, 
    deletePatrolQuestion,
    createPatrolSection,
    updatePatrolSection,
    deletePatrolSection,
    togglePatrolSectionActive
} from '@/ai/flows/manage-patrols';
import { resetAllPatrolCounts } from '@/ai/flows/manage-duels';
import { generatePatrolQuestions } from '@/ai/flows/patrol-question-generator';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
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
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import { Skeleton } from '@/components/ui/skeleton';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from '@/components/ui/accordion';
import { cn } from '@/lib/utils';
import Papa from 'papaparse';
import { useGuild } from '@/context/GuildContext';


const gradeLevels = ['Kindergarten', '1st Grade', '2nd Grade', '3rd Grade', '4th Grade', '5th Grade', '6th Grade', '7th Grade', '8th Grade', '9th Grade', '10th Grade', '11th Grade', '12th Grade'];

const sensitivityDescriptions = {
  Lenient: "The AI will be forgiving of typos and minor errors. The student should mention some of the key concepts from the ideal answer or keywords to get a good score.",
  Standard: "The AI will expect a reasonably well-formed answer that includes key concepts from the ideal answer and the provided keywords.",
  Strict: "The AI will expect a precise and well-articulated answer based only on the ideal answer and keywords. It will penalize for significant errors or vagueness.",
  "AI's Judgement": "The AI will use its own expert knowledge to judge correctness. The 'Ideal Answer' is a guideline, but different, factually correct answers will be accepted."
};


function QuestionEditor({ isOpen, onOpenChange, question, sectionId, onSave, isSaving }: { 
    isOpen: boolean, 
    onOpenChange: (open: boolean) => void, 
    question: Partial<PatrolQuestion> | null, 
    sectionId: string,
    onSave: (q: Partial<PatrolQuestion>) => void, 
    isSaving: boolean 
}) {
    const [currentQuestion, setCurrentQuestion] = useState<Partial<PatrolQuestion>>({});

    useEffect(() => {
        if (isOpen) {
            setCurrentQuestion(question || { difficulty: 'Meadows', text: '', idealAnswer: '', keywords: '', sectionId });
        }
    }, [isOpen, question, sectionId]);

    const handleFieldChange = (field: keyof PatrolQuestion, value: any) => {
        setCurrentQuestion(prev => ({ ...prev, [field]: value }));
    };

    return (
        <Dialog open={isOpen} onOpenChange={onOpenChange}>
            <DialogContent>
                <DialogHeader>
                    <DialogTitle>{question?.id ? 'Edit Question' : 'Add New Question'}</DialogTitle>
                </DialogHeader>
                <div className="space-y-4 py-4">
                    <div className="space-y-2">
                        <Label htmlFor="q-text">Question</Label>
                        <Textarea id="q-text" value={currentQuestion.text || ''} onChange={e => handleFieldChange('text', e.target.value)} />
                    </div>
                    <div className="space-y-2">
                        <Label htmlFor="q-answer">Ideal Answer</Label>
                        <Textarea id="q-answer" value={currentQuestion.idealAnswer || ''} onChange={e => handleFieldChange('idealAnswer', e.target.value)} />
                    </div>
                     <div className="space-y-2">
                        <Label htmlFor="q-keywords">Keywords (Optional, comma-separated)</Label>
                        <Input id="q-keywords" value={currentQuestion.keywords || ''} onChange={e => handleFieldChange('keywords', e.target.value)} />
                    </div>
                    {/* The difficulty is now determined by the section, so this input is not needed when editing/creating a question within a section */}
                </div>
                <DialogFooter>
                    <Button variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
                    <Button onClick={() => onSave(currentQuestion)} disabled={isSaving}>
                        {isSaving && <Loader2 className="mr-2 h-4 w-4 animate-spin"/>}
                        Save
                    </Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
}


export default function ManagePatrolsPage() {
    const router = useRouter();
    const { toast } = useToast();
    const [teacher, setTeacher] = useState<User | null>(null);
    const [isLoading, setIsLoading] = useState(true);
    const [settings, setSettings] = useState<PatrolSettings | null>(null);
    const [questions, setQuestions] = useState<PatrolQuestion[]>([]);
    const [sections, setSections] = useState<PatrolSection[]>([]);
    
    // Dialog states
    const [isQuestionEditorOpen, setIsQuestionEditorOpen] = useState(false);
    const [editingQuestion, setEditingQuestion] = useState<PatrolQuestion | null>(null);
    const [questionToDelete, setQuestionToDelete] = useState<PatrolQuestion | null>(null);
    const [isSectionDialogOpen, setIsSectionDialogOpen] = useState(false);
    const [editingSection, setEditingSection] = useState<PatrolSection | null>(null);
    const [sectionToDelete, setSectionToDelete] = useState<PatrolSection | null>(null);
    const [newSectionForDifficulty, setNewSectionForDifficulty] = useState<PatrolSection['difficulty'] | null>(null);

    const [isSaving, setIsSaving] = useState(false);
    
    const [aiSubject, setAiSubject] = useState('');
    const [aiGradeLevel, setAiGradeLevel] = useState('');
    const [aiNumQuestions, setAiNumQuestions] = useState<number | string>(3);
    const [aiTargetSectionId, setAiTargetSectionId] = useState('');
    const [isGeneratingQuestions, setIsGeneratingQuestions] = useState(false);
    
    const [isUploadingCsv, setIsUploadingCsv] = useState(false);
    
    const [isResettingPatrols, setIsResettingPatrols] = useState(false);
    
    const [activeTab, setActiveTab] = useState<'Meadows' | 'Badlands' | 'Mountains'>('Meadows');

    const [sectionName, setSectionName] = useState('');
    const { activeGuild } = useGuild();
    const [mainTeacherUid, setMainTeacherUid] = useState<string | null>(null);

    // Music state
    const [musicFiles, setMusicFiles] = useState<{ [key: string]: File | null }>({
        meadows: null,
        badlands: null,
        mountains: null,
    });
    const [isUploadingMusic, setIsUploadingMusic] = useState<string | null>(null);

    useEffect(() => {
        const unsubscribe = onAuthStateChanged(auth, async user => {
            if (user) {
                setTeacher(user);
                const teacherDocRef = doc(db, 'teachers', user.uid);
                const teacherDocSnap = await getDoc(teacherDocRef);
                if (teacherDocSnap.exists() && teacherDocSnap.data().accountType === 'co-teacher') {
                    setMainTeacherUid(teacherDocSnap.data().mainTeacherUid);
                } else {
                    setMainTeacherUid(user.uid);
                }
            } else {
                router.push('/teacher/login');
            }
        });
        return () => unsubscribe();
    }, [router]);

    useEffect(() => {
        if (!mainTeacherUid) return;
        
        getPatrolSettings(mainTeacherUid).then(setSettings).finally(() => setIsLoading(false));
        
        const qSections = query(collection(db, 'teachers', mainTeacherUid, 'patrolSections'), orderBy('name', 'asc'));
        const unsubSections = onSnapshot(qSections, (snapshot) => {
            setSections(snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as PatrolSection)));
        });

        const qQuestions = query(collection(db, 'teachers', mainTeacherUid, 'patrolQuestions'));
        const unsubQuestions = onSnapshot(qQuestions, (snapshot) => {
            setQuestions(snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as PatrolQuestion)));
        });

        return () => {
            unsubSections();
            unsubQuestions();
        }
    }, [mainTeacherUid]);
    
    const handleSettingsChange = (field: keyof PatrolSettings, value: any) => {
        if (!settings) return;
        
        const deepClone = JSON.parse(JSON.stringify(settings));

        if (field === 'rewards') {
            const [parent, child] = value.key.split('.');
            if (deepClone.rewards && deepClone.rewards[parent as keyof typeof deepClone.rewards]) {
                (deepClone.rewards[parent as keyof typeof deepClone.rewards] as any)[child] = value.value;
            }
        } else if (field === 'loot') {
            if (deepClone.loot) {
                (deepClone.loot as any)[value.key as keyof PatrolSettings['loot']] = value.value;
            }
        } else if (field === 'music') {
             if (!deepClone.music) deepClone.music = { meadows: '', badlands: '', mountains: '' };
            (deepClone.music as any)[value.key] = value.value;
        } else if (field === 'scoreBonuses') {
             if (!deepClone.scoreBonuses) deepClone.scoreBonuses = { isEnabled: false, bonus60to70: 0, bonus70to80: 0, bonus80to90: 0, bonus90to99: 0, bonus100: 0 };
            (deepClone.scoreBonuses as any)[value.key] = value.value;
        }
        else {
            (deepClone as any)[field] = value;
        }
        setSettings(deepClone);
    };

    const handleClearMusic = (difficulty: 'meadows' | 'badlands' | 'mountains') => {
        handleSettingsChange('music', { key: difficulty, value: '' });
        toast({ title: 'Music Track Cleared', description: `Music for ${difficulty} has been removed. Click "Save All Settings" to confirm.` });
    };

    const handleMusicUpload = async (difficulty: 'meadows' | 'badlands' | 'mountains') => {
        const file = musicFiles[difficulty];
        if (!file || !mainTeacherUid) {
            toast({ variant: 'destructive', title: 'No File Selected' });
            return;
        }

        setIsUploadingMusic(difficulty);
        try {
            const storage = getStorage(app);
            const musicId = uuidv4();
            const storageRef = ref(storage, `patrol-music/${mainTeacherUid}/${musicId}`);
            
            await uploadBytes(storageRef, file);
            const downloadUrl = await getDownloadURL(storageRef);

            const newMusicSettings = {
                ...settings?.music,
                [difficulty]: downloadUrl
            };

            const result = await updatePatrolSettings(mainTeacherUid, { music: newMusicSettings });
            if (!result.success) throw new Error(result.error);

            toast({ title: 'Upload Successful!', description: `${difficulty} music has been updated.` });
            
            setMusicFiles(prev => ({ ...prev, [difficulty]: null }));
        } catch (error: any) {
            console.error("Error uploading music:", error);
            toast({ variant: 'destructive', title: 'Upload Failed', description: error.message });
        } finally {
            setIsUploadingMusic(null);
        }
    };

    const handleSaveSettings = async () => {
        if (!mainTeacherUid || !settings) return;
        setIsSaving(true);
        const result = await updatePatrolSettings(mainTeacherUid, settings);
        if (result.success) {
            toast({ title: 'Settings Saved' });
        } else {
            toast({ variant: 'destructive', title: 'Error', description: result.error });
        }
        setIsSaving(false);
    };
    
    const handleSaveQuestion = async (questionData: Partial<PatrolQuestion>) => {
        if (!mainTeacherUid) return;
        setIsSaving(true);
        try {
            if (questionData.id) {
                await updatePatrolQuestion(mainTeacherUid, questionData as PatrolQuestion);
            } else {
                await addPatrolQuestion(mainTeacherUid, questionData as Omit<PatrolQuestion, 'id'>);
            }
            toast({ title: 'Question Saved' });
            setIsQuestionEditorOpen(false);
        } catch (error: any) {
            toast({ variant: 'destructive', title: 'Error', description: error.message });
        } finally {
            setIsSaving(false);
        }
    };
    
    const handleDeleteQuestion = async () => {
        if (!mainTeacherUid || !questionToDelete) return;
        setIsSaving(true);
        try {
            await deletePatrolQuestion(mainTeacherUid, questionToDelete.id, questionToDelete.sectionId);
            toast({ title: 'Question Deleted' });
        } catch (error: any) {
            toast({ variant: 'destructive', title: 'Error', description: error.message });
        } finally {
            setIsSaving(false);
            setQuestionToDelete(null);
        }
    };

    const handleSaveSection = async () => {
        if (!mainTeacherUid || !activeGuild) return;
        if (!sectionName.trim()) {
            toast({ variant: 'destructive', title: 'Name required' });
            return;
        }
        setIsSaving(true);
        try {
            if (editingSection) {
                await updatePatrolSection(mainTeacherUid, editingSection.id, sectionName);
            } else if (newSectionForDifficulty) {
                await createPatrolSection(mainTeacherUid, sectionName, newSectionForDifficulty, activeGuild.id);
            }
            toast({ title: 'Section saved' });
            setIsSectionDialogOpen(false);
        } catch (error: any) {
            toast({ variant: 'destructive', title: 'Error', description: error.message });
        } finally {
            setIsSaving(false);
        }
    };
    
    const handleDeleteSection = async () => {
        if (!mainTeacherUid || !sectionToDelete) return;
        setIsSaving(true);
        try {
            await deletePatrolSection(mainTeacherUid, sectionToDelete.id);
            toast({ title: 'Section deleted' });
        } catch (error: any) {
            toast({ variant: 'destructive', title: 'Error', description: error.message });
        } finally {
            setIsSaving(false);
            setSectionToDelete(null);
        }
    };

    const handleToggleSectionActive = async (section: PatrolSection) => {
        if (!mainTeacherUid) return;
        setIsSaving(true);
        try {
            await togglePatrolSectionActive(mainTeacherUid, section.id, !section.isActive);
        } catch (error: any) {
            toast({ variant: 'destructive', title: 'Error', description: error.message });
        } finally {
            setIsSaving(false);
        }
    };
    
    const handleGenerateQuestions = async () => {
        if (!aiSubject || !aiGradeLevel || !aiNumQuestions || !settings || !aiTargetSectionId) {
            toast({ variant: 'destructive', title: 'Missing Info', description: 'Please provide a subject, grade, number of questions, and target section.' });
            return;
        }
        setIsGeneratingQuestions(true);
        try {
            const results = await generatePatrolQuestions({
                subject: aiSubject,
                gradeLevel: aiGradeLevel,
                numQuestions: Number(aiNumQuestions),
                sensitivity: settings.aiGradingSensitivity || 'Standard',
                difficulty: activeTab,
            });
            const questionPromises = results.map(q => addPatrolQuestion(mainTeacherUid!, { ...q, difficulty: activeTab, sectionId: aiTargetSectionId }));
            await Promise.all(questionPromises);
            toast({ title: 'Questions Generated!', description: `${results.length} questions have been added to the selected section.` });
        } catch (error: any) {
            toast({ variant: 'destructive', title: 'Generation Failed', description: error.message });
        } finally {
            setIsGeneratingQuestions(false);
        }
    }
    
    const handleFileUpload = (event: React.ChangeEvent<HTMLInputElement>, sectionId: string) => {
        if (!sectionId) {
            toast({ variant: 'destructive', title: 'No Section Selected', description: 'This is a bug. Section ID is missing.' });
            return;
        }
        
        const file = event.target.files?.[0];
        if (!file || !mainTeacherUid) return;

        setIsUploadingCsv(true);

        Papa.parse<any>(file, {
            header: true,
            skipEmptyLines: true,
            complete: async (results) => {
                const requiredHeaders = ['Question', 'Answer', 'Keywords'];
                const fileHeaders = results.meta.fields || [];

                if (!requiredHeaders.every(h => fileHeaders.includes(h))) {
                    toast({
                        variant: 'destructive',
                        title: 'Invalid CSV Headers',
                        description: `CSV must contain headers: ${requiredHeaders.join(', ')}`,
                        duration: 8000,
                    });
                    setIsUploadingCsv(false);
                    return;
                }
                
                let questionsAdded = 0;
                for (const row of results.data) {
                    const questionText = row.Question?.trim();
                    const idealAnswer = row.Answer?.trim();
                    if (!questionText || !idealAnswer) continue;
                    
                    try {
                        const result = await addPatrolQuestion(mainTeacherUid, {
                            text: questionText,
                            idealAnswer: idealAnswer,
                            keywords: row.Keywords?.trim() || '',
                            difficulty: activeTab,
                            sectionId: sectionId,
                        });
                        if (result.success) questionsAdded++;
                    } catch (e) { /* ignore individual failures */ }
                }

                toast({
                    title: 'CSV Import Complete',
                    description: `${questionsAdded} questions were added to the selected section.`
                });
                setIsUploadingCsv(false);
            },
            error: (error: any) => {
                toast({ variant: 'destructive', title: 'CSV Parsing Error', description: error.message });
                setIsUploadingCsv(false);
            }
        });
        event.target.value = '';
    };

    const handleResetPatrols = async () => {
        if (!teacher) return;
        setIsResettingPatrols(true);
        try {
            const result = await resetAllPatrolCounts(teacher.uid);
            if (result.success) {
                toast({ title: 'Patrols Reset', description: result.message });
            } else {
                throw new Error(result.error);
            }
        } catch (error: any) {
             toast({ variant: 'destructive', title: 'Reset Failed', description: error.message });
        } finally {
            setIsResettingPatrols(false);
        }
    };
    
    const sectionsForTab = useMemo(() => sections.filter(s => s.difficulty === activeTab && (s.guildId || 'primary') === activeGuild?.id), [sections, activeTab, activeGuild]);

    if (isLoading || !settings) {
        return (
            <div className="flex min-h-screen w-full flex-col bg-muted/40">
                <TeacherHeader />
                <main className="flex-1 p-4 md:p-6 lg:p-8"><Loader2 className="mx-auto h-12 w-12 animate-spin" /></main>
            </div>
        )
    }

    return (
        <>
            <QuestionEditor 
                isOpen={isQuestionEditorOpen} 
                onOpenChange={setIsQuestionEditorOpen} 
                question={editingQuestion}
                sectionId={editingQuestion?.sectionId || ''} 
                onSave={handleSaveQuestion} 
                isSaving={isSaving} 
            />
            <AlertDialog open={!!questionToDelete} onOpenChange={() => setQuestionToDelete(null)}>
                <AlertDialogContent>
                    <AlertDialogHeader>
                        <AlertDialogTitle>Delete this question?</AlertDialogTitle>
                        <AlertDialogDescription>This action cannot be undone.</AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                        <AlertDialogCancel>Cancel</AlertDialogCancel>
                        <AlertDialogAction onClick={handleDeleteQuestion} disabled={isSaving} className="bg-destructive hover:bg-destructive/90">
                           {isSaving ? <Loader2 className="mr-2 h-4 w-4 animate-spin"/> : null} Delete
                        </AlertDialogAction>
                    </AlertDialogFooter>
                </AlertDialogContent>
            </AlertDialog>
            <Dialog open={isSectionDialogOpen} onOpenChange={setIsSectionDialogOpen}>
                <DialogContent>
                    <DialogHeader>
                        <DialogTitle>{editingSection ? 'Edit Section Name' : `Create New ${newSectionForDifficulty} Section`}</DialogTitle>
                    </DialogHeader>
                    <div className="py-4">
                        <Label htmlFor="section-name">Section Name</Label>
                        <Input id="section-name" value={sectionName} onChange={(e) => setSectionName(e.target.value)} placeholder="e.g., Unit 3: Ecosystems"/>
                    </div>
                    <DialogFooter>
                        <Button variant="outline" onClick={() => setIsSectionDialogOpen(false)}>Cancel</Button>
                        <Button onClick={handleSaveSection} disabled={isSaving}>
                            {isSaving && <Loader2 className="mr-2 h-4 w-4 animate-spin"/>}
                            Save
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>
            <AlertDialog open={!!sectionToDelete} onOpenChange={() => setSectionToDelete(null)}>
                 <AlertDialogContent>
                    <AlertDialogHeader>
                        <AlertDialogTitle>Delete section "{sectionToDelete?.name}"?</AlertDialogTitle>
                        <AlertDialogDescription>This will delete the section and all questions within it. This action is irreversible.</AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                        <AlertDialogCancel>Cancel</AlertDialogCancel>
                        <AlertDialogAction onClick={handleDeleteSection} disabled={isSaving} className="bg-destructive hover:bg-destructive/90">
                           {isSaving ? <Loader2 className="mr-2 h-4 w-4 animate-spin"/> : null} Delete
                        </AlertDialogAction>
                    </AlertDialogFooter>
                </AlertDialogContent>
            </AlertDialog>

            <div className="flex min-h-screen w-full flex-col bg-muted/40">
                <TeacherHeader />
                <main className="flex-1 p-4 md:p-6 lg:p-8">
                    <div className="w-full max-w-5xl mx-auto space-y-6">
                        <Button variant="outline" onClick={() => router.push('/teacher/dashboard')}>
                            <ArrowLeft className="mr-2 h-4 w-4" /> Back to Podium
                        </Button>
                        <Card>
                            <CardHeader>
                                <CardTitle className="flex items-center gap-2"><Settings/> Patrol Settings</CardTitle>
                                <CardDescription>Configure the rules for student patrols.</CardDescription>
                            </CardHeader>
                            <CardContent className="space-y-6">
                                <div className="space-y-4 p-4 border rounded-lg bg-background/50">
                                    <div className="flex items-center space-x-2">
                                        <Switch id="patrol-enabled" checked={settings.isPatrolsEnabled} onCheckedChange={(val) => handleSettingsChange('isPatrolsEnabled', val)} />
                                        <Label htmlFor="patrol-enabled" className="text-base font-semibold">Patrols are {settings.isPatrolsEnabled ? 'Enabled' : 'Disabled'}</Label>
                                    </div>
                                    <div className="flex items-end gap-4">
                                        <div className="space-y-2 max-w-xs flex-grow">
                                            <Label htmlFor="daily-limit">Daily Patrol Limit</Label>
                                            <Input id="daily-limit" type="number" value={settings.dailyPatrolLimit || ''} onChange={e => handleSettingsChange('dailyPatrolLimit', Number(e.target.value))} />
                                        </div>
                                        <Button variant="secondary" onClick={handleResetPatrols} disabled={isResettingPatrols}>
                                            {isResettingPatrols ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <RefreshCcw className="mr-2 h-4 w-4" />}
                                            Reset All Patrol Counts
                                        </Button>
                                    </div>
                                    <div className="space-y-2 max-w-xs">
                                        <Label htmlFor="ai-sensitivity">AI Grading Sensitivity</Label>
                                        <Select value={settings.aiGradingSensitivity || 'Standard'} onValueChange={(value) => handleSettingsChange('aiGradingSensitivity', value)}>
                                            <SelectTrigger id="ai-sensitivity"><SelectValue/></SelectTrigger>
                                            <SelectContent>
                                                <SelectItem value="Lenient">Lenient</SelectItem>
                                                <SelectItem value="Standard">Standard</SelectItem>
                                                <SelectItem value="Strict">Strict</SelectItem>
                                                <SelectItem value="AI's Judgement">AI's Judgement</SelectItem>
                                            </SelectContent>
                                        </Select>
                                        <CardDescription className="pt-2 text-xs">
                                            {sensitivityDescriptions[settings.aiGradingSensitivity as keyof typeof sensitivityDescriptions] || sensitivityDescriptions.Standard}
                                        </CardDescription>
                                    </div>
                                </div>
                                <Card>
                                    <CardHeader><CardTitle>Rewards & Music</CardTitle></CardHeader>
                                    <CardContent>
                                        <Tabs defaultValue="meadows">
                                            <TabsList className="grid w-full grid-cols-3">
                                                <TabsTrigger value="meadows">Meadows</TabsTrigger>
                                                <TabsTrigger value="badlands">Badlands</TabsTrigger>
                                                <TabsTrigger value="mountains">Mountains</TabsTrigger>
                                            </TabsList>
                                            {(['meadows', 'badlands', 'mountains'] as const).map(diff => (
                                                <TabsContent key={diff} value={diff} className="mt-4 space-y-4">
                                                    <div className="grid grid-cols-2 gap-4">
                                                        <div className="space-y-1">
                                                            <Label htmlFor={`${diff}-xp`}>XP Reward</Label>
                                                            <Input id={`${diff}-xp`} type="number" value={settings.rewards[diff]?.xp || ''} onChange={e => handleSettingsChange('rewards', { key: `${diff}.xp`, value: Number(e.target.value) })} />
                                                        </div>
                                                        <div className="space-y-1">
                                                            <Label htmlFor={`${diff}-gold`}>Gold Reward</Label>
                                                            <Input id={`${diff}-gold`} type="number" value={settings.rewards[diff]?.gold || ''} onChange={e => handleSettingsChange('rewards', { key: `${diff}.gold`, value: Number(e.target.value) })} />
                                                        </div>
                                                    </div>
                                                    <div className="space-y-2">
                                                        <Label htmlFor={`${diff}-music`}>Music (Optional)</Label>
                                                        <div className="p-4 border rounded-md space-y-2">
                                                            <div className="flex items-center gap-2">
                                                                <Label htmlFor={`${diff}-music-upload`} className={cn(buttonVariants({ variant: 'secondary' }), "cursor-pointer")}>
                                                                    <Upload className="mr-2 h-4 w-4" />
                                                                    Choose File
                                                                </Label>
                                                                <Input 
                                                                    id={`${diff}-music-upload`} 
                                                                    type="file" accept="audio/mpeg, audio/wav" 
                                                                    className="hidden" 
                                                                    disabled={isUploadingMusic === diff}
                                                                    onChange={(e) => {
                                                                        if (e.target.files && e.target.files[0]) {
                                                                            setMusicFiles(prev => ({ ...prev, [diff]: e.target.files![0] }));
                                                                        }
                                                                    }}
                                                                />
                                                                {musicFiles[diff] && (
                                                                    <>
                                                                        <Button onClick={() => handleMusicUpload(diff)} disabled={!musicFiles[diff] || !!isUploadingMusic}>
                                                                            {isUploadingMusic === diff ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Upload className="mr-2 h-4 w-4" />}
                                                                            Upload
                                                                        </Button>
                                                                        <Button variant="ghost" size="icon" onClick={() => setMusicFiles(prev => ({ ...prev, [diff]: null }))}>
                                                                            <X className="h-4 w-4" />
                                                                        </Button>
                                                                    </>
                                                                )}
                                                            </div>
                                                            {musicFiles[diff] && <p className="text-sm text-muted-foreground">Selected: {musicFiles[diff]?.name}</p>}

                                                             {settings.music?.[diff] && (
                                                                <div className="pt-2">
                                                                    <Label className="text-xs">Current Music</Label>
                                                                    <div className="flex items-center gap-2">
                                                                        <audio src={settings.music[diff]} controls className="w-full mt-1 h-10"></audio>
                                                                        <Button variant="destructive" size="icon" onClick={() => handleClearMusic(diff)}>
                                                                            <Trash2 className="h-4 w-4" />
                                                                        </Button>
                                                                    </div>
                                                                </div>
                                                            )}
                                                        </div>
                                                    </div>
                                                </TabsContent>
                                            ))}
                                        </Tabs>
                                    </CardContent>
                                </Card>

                                <Card>
                                    <CardHeader><CardTitle>Loot Drop Settings</CardTitle></CardHeader>
                                    <CardContent className="grid grid-cols-2 gap-4">
                                        <div className="space-y-1">
                                            <Label htmlFor="loot-chance">Drop Chance (%)</Label>
                                            <Input id="loot-chance" type="number" value={settings.loot.dropChance} onChange={e => handleSettingsChange('loot', { key: 'dropChance', value: Number(e.target.value) })} />
                                        </div>
                                        <div />
                                        <div className="space-y-1">
                                            <Label htmlFor="loot-gold-min">Min Gold Bonus (%)</Label>
                                            <Input id="loot-gold-min" type="number" value={settings.loot.goldBonusMin} onChange={e => handleSettingsChange('loot', { key: 'goldBonusMin', value: Number(e.target.value) })} />
                                        </div>
                                        <div className="space-y-1">
                                            <Label htmlFor="loot-gold-max">Max Gold Bonus (%)</Label>
                                            <Input id="loot-gold-max" type="number" value={settings.loot.goldBonusMax} onChange={e => handleSettingsChange('loot', { key: 'goldBonusMax', value: Number(e.target.value) })} />
                                        </div>
                                        <div className="space-y-1">
                                            <Label htmlFor="loot-xp-min">Min XP Bonus (%)</Label>
                                            <Input id="loot-xp-min" type="number" value={settings.loot.xpBonusMin} onChange={e => handleSettingsChange('loot', { key: 'xpBonusMin', value: Number(e.target.value) })} />
                                        </div>
                                        <div className="space-y-1">
                                            <Label htmlFor="loot-xp-max">Max XP Bonus (%)</Label>
                                            <Input id="loot-xp-max" type="number" value={settings.loot.xpBonusMax} onChange={e => handleSettingsChange('loot', { key: 'xpBonusMax', value: Number(e.target.value) })} />
                                        </div>
                                    </CardContent>
                                </Card>

                                <Card>
                                    <CardHeader>
                                        <CardTitle>Performance Score Bonuses</CardTitle>
                                        <div className="flex items-center space-x-2 pt-2">
                                            <Switch id="score-bonus-enabled" checked={settings.scoreBonuses?.isEnabled} onCheckedChange={(val) => handleSettingsChange('scoreBonuses', { key: 'isEnabled', value: val })} />
                                            <Label htmlFor="score-bonus-enabled">Enable Score Bonuses</Label>
                                        </div>
                                    </CardHeader>
                                    <CardContent className="grid grid-cols-2 lg:grid-cols-5 gap-4">
                                        {(['bonus60to70', 'bonus70to80', 'bonus80to90', 'bonus90to99', 'bonus100'] as const).map(key => (
                                            <div key={key} className="space-y-1">
                                                <Label htmlFor={key}>{key.replace('bonus', '').replace('to', '-')} Bonus (%)</Label>
                                                <Input id={key} type="number" value={settings.scoreBonuses?.[key] || ''} onChange={e => handleSettingsChange('scoreBonuses', { key, value: Number(e.target.value)})} disabled={!settings.scoreBonuses?.isEnabled} />
                                            </div>
                                        ))}
                                    </CardContent>
                                </Card>

                            </CardContent>
                            <CardFooter>
                                <Button onClick={handleSaveSettings} disabled={isSaving}>
                                    {isSaving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />}
                                    Save All Settings
                                </Button>
                            </CardFooter>
                        </Card>
                         <Card>
                            <CardHeader>
                                <CardTitle className="flex items-center gap-2"><Dna /> Patrol Question Bank for {activeGuild?.name}</CardTitle>
                                <CardDescription>Manage the questions students will encounter on patrol.</CardDescription>
                            </CardHeader>
                            <CardContent>
                                <Card className="p-6 bg-background/30 mb-6">
                                  <h3 className="text-xl font-semibold flex items-center gap-2 mb-4"><Sparkles className="text-primary" /> Generate Questions with the Oracle</h3>
                                   <div className="space-y-4">
                                      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                          <div className="space-y-2">
                                              <Label>Target Section</Label>
                                                <Select key={activeTab} value={aiTargetSectionId} onValueChange={setAiTargetSectionId}>
                                                  <SelectTrigger><SelectValue placeholder="Select a section..." /></SelectTrigger>
                                                  <SelectContent>
                                                      {sectionsForTab.map(s => <SelectItem key={s.id} value={s.id}>{s.name}</SelectItem>)}
                                                  </SelectContent>
                                              </Select>
                                          </div>
                                          <div className="space-y-2">
                                              <Label htmlFor="ai-grade">Grade Level</Label>
                                              <Select onValueChange={setAiGradeLevel} value={aiGradeLevel} disabled={isGeneratingQuestions}>
                                                  <SelectTrigger id="ai-grade"><SelectValue placeholder="Choose a grade..." /></SelectTrigger>
                                                  <SelectContent>{gradeLevels.map(g => <SelectItem key={g} value={g}>{g}</SelectItem>)}</SelectContent>
                                              </Select>
                                          </div>
                                      </div>
                                      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                          <div className="space-y-2">
                                              <Label htmlFor="ai-subject">Subject / Topic</Label>
                                              <Input id="ai-subject" placeholder="e.g. Photosynthesis" value={aiSubject} onChange={(e) => setAiSubject(e.target.value)} disabled={isGeneratingQuestions} />
                                          </div>
                                          <div className="space-y-2">
                                              <Label htmlFor="ai-num-questions">Number of Questions (1-5)</Label>
                                              <Input id="ai-num-questions" type="number" min="1" max="5" value={aiNumQuestions} onChange={(e) => setAiNumQuestions(e.target.value)} disabled={isGeneratingQuestions}/>
                                          </div>
                                      </div>
                                      <Button onClick={handleGenerateQuestions} disabled={isGeneratingQuestions || !aiSubject || !aiGradeLevel || !aiTargetSectionId}>
                                          {isGeneratingQuestions ? <Loader2 className="mr-2 h-4 w-4 animate-spin"/> : <Sparkles className="mr-2 h-4 w-4" />}
                                          Generate Questions
                                      </Button>
                                  </div>
                                </Card>
                                <Tabs value={activeTab} onValueChange={(v) => { setActiveTab(v as any); setAiTargetSectionId(''); }} className="mt-6">
                                    <TabsList className="grid w-full grid-cols-3">
                                        <TabsTrigger value="Meadows">The Meadows</TabsTrigger>
                                        <TabsTrigger value="Badlands">The Badlands</TabsTrigger>
                                        <TabsTrigger value="Mountains">The Mountains</TabsTrigger>
                                    </TabsList>
                                    {(['Meadows', 'Badlands', 'Mountains'] as const).map(difficulty => (
                                        <TabsContent key={difficulty} value={difficulty} className="mt-4 space-y-4">
                                            <Button onClick={() => { setNewSectionForDifficulty(difficulty); setEditingSection(null); setSectionName(''); setIsSectionDialogOpen(true); }}>
                                                <PlusCircle className="mr-2 h-4 w-4" /> Add Section to {difficulty}
                                            </Button>
                                            <Accordion type="multiple" className="w-full">
                                                {sectionsForTab.map(section => (
                                                    <AccordionItem key={section.id} value={section.id}>
                                                        <div className="flex items-center w-full">
                                                            <AccordionTrigger className="text-lg flex-grow hover:no-underline">
                                                                <div className="flex items-center gap-2">
                                                                    <span>{section.name}</span>
                                                                    <span className="text-sm text-muted-foreground">({section.questionCount || 0} questions)</span>
                                                                </div>
                                                            </AccordionTrigger>
                                                            <div className="flex items-center gap-2 pr-4">
                                                                <span className="text-sm font-semibold">{section.isActive ? 'Active' : 'Inactive'}</span>
                                                                <Switch checked={section.isActive} onCheckedChange={() => handleToggleSectionActive(section)} disabled={isSaving}/>
                                                                <Button size="icon" variant="ghost" onClick={() => { setEditingSection(section); setSectionName(section.name); setIsSectionDialogOpen(true); }}><Edit className="h-4 w-4"/></Button>
                                                                <Button size="icon" variant="ghost" onClick={() => setSectionToDelete(section)}><Trash2 className="h-4 w-4 text-destructive"/></Button>
                                                            </div>
                                                        </div>
                                                        <AccordionContent className="p-2 space-y-2">
                                                            <div className="flex gap-2">
                                                                <Button size="sm" variant="outline" onClick={() => { setEditingQuestion({ sectionId: section.id, difficulty: section.difficulty }); setIsQuestionEditorOpen(true); }}><PlusCircle className="mr-2 h-4 w-4" /> Add Question</Button>
                                                                <div>
                                                                    <Label htmlFor={`csv-upload-${section.id}`} className={cn(buttonVariants({ variant: 'secondary', size: 'sm' }), "cursor-pointer")}>
                                                                        <Upload className="mr-2 h-4 w-4" />
                                                                        Upload CSV
                                                                    </Label>
                                                                    <Input 
                                                                        id={`csv-upload-${section.id}`} 
                                                                        type="file" 
                                                                        accept=".csv" 
                                                                        className="hidden" 
                                                                        onChange={(e) => handleFileUpload(e, section.id)}
                                                                        disabled={isUploadingCsv}
                                                                    />
                                                                </div>
                                                                 <a href="/patrol-questions-template.csv" className={cn(buttonVariants({ variant: 'link', size: 'sm' }))} download>
                                                                    Download Template
                                                                </a>
                                                            </div>
                                                            <Table>
                                                                <TableBody>
                                                                    {questions.filter(q => q.sectionId === section.id).map(q => (
                                                                        <TableRow key={q.id}>
                                                                            <TableCell>{q.text}</TableCell>
                                                                            <TableCell className="text-right">
                                                                                <Button variant="ghost" size="icon" onClick={() => { setEditingQuestion(q); setIsQuestionEditorOpen(true); }}><Edit className="h-4 w-4" /></Button>
                                                                                <Button variant="ghost" size="icon" onClick={() => setQuestionToDelete(q)}><Trash2 className="h-4 w-4 text-destructive" /></Button>
                                                                            </TableCell>
                                                                        </TableRow>
                                                                    ))}
                                                                </TableBody>
                                                            </Table>
                                                        </AccordionContent>
                                                    </AccordionItem>
                                                ))}
                                            </Accordion>
                                        </TabsContent>
                                    ))}
                                </Tabs>
                            </CardContent>
                        </Card>
                    </div>
                </main>
            </div>
        </>
    );
}
