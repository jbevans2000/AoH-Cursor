
'use client';

import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { TeacherHeader } from '@/components/teacher/teacher-header';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Card, CardContent, CardHeader, CardTitle, CardDescription, CardFooter } from '@/components/ui/card';
import { Textarea } from '@/components/ui/textarea';
import { ArrowLeft, PlusCircle, Trash2, Edit, Loader2, Save, Sparkles, Upload, Dna, Settings, ShieldAlert, Star, Coins, Music, RefreshCcw } from 'lucide-react';
import { useToast } from '@/hooks/use-toast';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { auth, db, app } from '@/lib/firebase';
import { getStorage, ref, uploadBytes, getDownloadURL } from 'firebase/storage';
import { v4 as uuidv4 } from 'uuid';
import { collection, onSnapshot, query, where, orderBy, doc, getDoc } from 'firebase/firestore';
import type { PatrolQuestion, PatrolSettings } from '@/lib/patrols';
import { 
    getPatrolSettings, 
    updatePatrolSettings, 
    addPatrolQuestion, 
    updatePatrolQuestion, 
    deletePatrolQuestion,
    deleteAllPatrolQuestions,
    deletePatrolQuestionsByDifficulty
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
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import { Skeleton } from '@/components/ui/skeleton';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { cn } from '@/lib/utils';
import Papa from 'papaparse';
import { buttonVariants } from '@/components/ui/button';
import { useGuild } from '@/context/GuildContext';


const gradeLevels = ['Kindergarten', '1st Grade', '2nd Grade', '3rd Grade', '4th Grade', '5th Grade', '6th Grade', '7th Grade', '8th Grade', '9th Grade', '10th Grade', '11th Grade', '12th Grade'];


function QuestionEditor({ isOpen, onOpenChange, question, onSave, isSaving }: { isOpen: boolean, onOpenChange: (open: boolean) => void, question: Partial<PatrolQuestion> | null, onSave: (q: Partial<PatrolQuestion>) => void, isSaving: boolean }) {
    const [currentQuestion, setCurrentQuestion] = useState<Partial<PatrolQuestion>>({});

    useEffect(() => {
        if (isOpen) {
            setCurrentQuestion(question || { difficulty: 'Meadows', text: '', idealAnswer: '', keywords: '' });
        }
    }, [isOpen, question]);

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
                    <div className="space-y-2">
                        <Label htmlFor="q-difficulty">Difficulty</Label>
                        <Select value={currentQuestion.difficulty} onValueChange={(v) => handleFieldChange('difficulty', v as PatrolQuestion['difficulty'])}>
                            <SelectTrigger><SelectValue /></SelectTrigger>
                            <SelectContent>
                                <SelectItem value="Meadows">Meadows</SelectItem>
                                <SelectItem value="Badlands">Badlands</SelectItem>
                                <SelectItem value="Mountains">Mountains</SelectItem>
                            </SelectContent>
                        </Select>
                    </div>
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
    
    const [isQuestionEditorOpen, setIsQuestionEditorOpen] = useState(false);
    const [editingQuestion, setEditingQuestion] = useState<PatrolQuestion | null>(null);
    const [questionToDelete, setQuestionToDelete] = useState<PatrolQuestion | null>(null);
    const [difficultyToDelete, setDifficultyToDelete] = useState<'Meadows' | 'Badlands' | 'Mountains' | null>(null);
    const [isClearingAll, setIsClearingAll] = useState(false);
    const [isUploadingCsv, setIsUploadingCsv] = useState(false);

    const [isSaving, setIsSaving] = useState(false);
    
    const [aiSubject, setAiSubject] = useState('');
    const [aiGradeLevel, setAiGradeLevel] = useState('');
    const [aiNumQuestions, setAiNumQuestions] = useState<number | string>(3);
    const [aiDifficulty, setAiDifficulty] = useState<PatrolQuestion['difficulty']>('Meadows');
    const [isGeneratingQuestions, setIsGeneratingQuestions] = useState(false);
    
    const [meadowsMusicFile, setMeadowsMusicFile] = useState<File | null>(null);
    const [badlandsMusicFile, setBadlandsMusicFile] = useState<File | null>(null);
    const [mountainsMusicFile, setMountainsMusicFile] = useState<File | null>(null);
    const [isUploadingMusic, setIsUploadingMusic] = useState<string | null>(null);
    const [isResettingPatrols, setIsResettingPatrols] = useState(false);
    
    const { activeGuild } = useGuild();

    useEffect(() => {
        const unsubscribe = onAuthStateChanged(auth, user => {
            if (user) {
                setTeacher(user);
            } else {
                router.push('/teacher/login');
            }
        });
        return () => unsubscribe();
    }, [router]);

    useEffect(() => {
        if (!teacher) return;
        
        getPatrolSettings(teacher.uid).then(setSettings).finally(() => setIsLoading(false));
        
        const q = query(collection(db, 'teachers', teacher.uid, 'patrolQuestions'));
        const unsubscribe = onSnapshot(q, (snapshot) => {
            setQuestions(snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as PatrolQuestion)));
        });

        return () => unsubscribe();
    }, [teacher]);
    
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
             if (!deepClone.music) deepClone.music = {};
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

    const handleSaveSettings = async () => {
        if (!teacher || !settings) return;
        setIsSaving(true);
        const result = await updatePatrolSettings(teacher.uid, settings);
        if (result.success) {
            toast({ title: 'Settings Saved' });
        } else {
            toast({ variant: 'destructive', title: 'Error', description: result.error });
        }
        setIsSaving(false);
    };
    
    const handleSaveQuestion = async (question: Partial<PatrolQuestion>) => {
        if (!teacher || !activeGuild) return;
        setIsSaving(true);
        try {
            if (question.id) {
                await updatePatrolQuestion(teacher.uid, question as PatrolQuestion);
            } else {
                await addPatrolQuestion(teacher.uid, { ...question, guildId: activeGuild.id } as Omit<PatrolQuestion, 'id'>);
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
        if (!teacher || !questionToDelete) return;
        setIsSaving(true);
        try {
            await deletePatrolQuestion(teacher.uid, questionToDelete.id);
            toast({ title: 'Question Deleted' });
        } catch (error: any) {
            toast({ variant: 'destructive', title: 'Error', description: error.message });
        } finally {
            setIsSaving(false);
            setQuestionToDelete(null);
        }
    };

    const handleClearAll = async () => {
        if (!teacher) return;
        setIsClearingAll(true);
        try {
            const result = await deleteAllPatrolQuestions(teacher.uid);
            if (result.success) {
                toast({ title: result.message });
            } else {
                throw new Error(result.error);
            }
        } catch (error: any) {
            toast({ variant: 'destructive', title: 'Error', description: error.message });
        } finally {
            setIsClearingAll(false);
        }
    };
    
    const handleClearDifficulty = async () => {
        if (!teacher || !difficultyToDelete) return;
        setIsSaving(true);
        try {
            const result = await deletePatrolQuestionsByDifficulty(teacher.uid, difficultyToDelete);
             if (result.success) {
                toast({ title: result.message });
            } else {
                throw new Error(result.error);
            }
        } catch (error: any) {
            toast({ variant: 'destructive', title: 'Error', description: error.message });
        } finally {
            setIsSaving(false);
            setDifficultyToDelete(null);
        }
    };
    
    const handleGenerateQuestions = async () => {
        if (!aiSubject || !aiGradeLevel || !aiNumQuestions || !settings || !activeGuild) {
            toast({ variant: 'destructive', title: 'Missing Info', description: 'Please provide a subject, grade, and number of questions.' });
            return;
        }
        setIsGeneratingQuestions(true);
        try {
            const results = await generatePatrolQuestions({
                subject: aiSubject,
                gradeLevel: aiGradeLevel,
                numQuestions: Number(aiNumQuestions),
                sensitivity: settings.aiGradingSensitivity || 'Standard',
                difficulty: aiDifficulty,
            });
            const questionPromises = results.map(q => addPatrolQuestion(teacher!.uid, { ...q, difficulty: aiDifficulty, guildId: activeGuild.id }));
            await Promise.all(questionPromises);
            toast({ title: 'Questions Generated!', description: `${results.length} questions have been added to the ${aiDifficulty} bank.` });
        } catch (error: any) {
            toast({ variant: 'destructive', title: 'Generation Failed', description: error.message });
        } finally {
            setIsGeneratingQuestions(false);
        }
    }
    
    const handleMusicUpload = async (difficulty: 'meadows' | 'badlands' | 'mountains', file: File | null) => {
        if (!file || !teacher) return;
        setIsUploadingMusic(difficulty);
        try {
            const storage = getStorage(app);
            const musicId = uuidv4();
            const storageRef = ref(storage, `patrol-music/${teacher.uid}/${musicId}`);
            
            await uploadBytes(storageRef, file);
            const downloadUrl = await getDownloadURL(storageRef);

            handleSettingsChange('music', { key: difficulty, value: downloadUrl });

            toast({ title: `${difficulty.charAt(0).toUpperCase() + difficulty.slice(1)} music updated!` });
        } catch (error) {
            console.error("Error uploading music:", error);
            toast({ variant: 'destructive', title: 'Upload Failed' });
        } finally {
            setIsUploadingMusic(null);
            if (difficulty === 'meadows') setMeadowsMusicFile(null);
            if (difficulty === 'badlands') setBadlandsMusicFile(null);
            if (difficulty === 'mountains') setMountainsMusicFile(null);
        }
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
    
    const handleFileUpload = (event: React.ChangeEvent<HTMLInputElement>) => {
        const file = event.target.files?.[0];
        if (!file || !teacher || !activeGuild) return;

        setIsUploadingCsv(true);

        Papa.parse<any>(file, {
            header: true,
            skipEmptyLines: true,
            complete: async (results) => {
                const requiredHeaders = ['Question', 'Answer', 'Keywords', 'Difficulty'];
                const fileHeaders = results.meta.fields || [];

                if (!requiredHeaders.every(h => fileHeaders.includes(h))) {
                    toast({
                        variant: 'destructive',
                        title: 'Invalid CSV Headers',
                        description: `CSV must contain the following headers: ${requiredHeaders.join(', ')}`,
                        duration: 8000,
                    });
                    setIsUploadingCsv(false);
                    return;
                }
                
                let questionsAdded = 0;
                let questionsFailed = 0;

                for (const row of results.data) {
                    const questionText = row.Question?.trim();
                    const idealAnswer = row.Answer?.trim();
                    const difficulty = row.Difficulty?.trim();
                    
                    if (!questionText || !idealAnswer || !difficulty) {
                        questionsFailed++;
                        continue;
                    }
                    
                    if (!['Meadows', 'Badlands', 'Mountains'].includes(difficulty)) {
                        questionsFailed++;
                        toast({variant: 'warning', title: 'Invalid Difficulty', description: `Skipped question "${questionText}" due to invalid difficulty "${difficulty}".`})
                        continue;
                    }
                    
                    try {
                        const result = await addPatrolQuestion(teacher.uid, {
                            text: questionText,
                            idealAnswer: idealAnswer,
                            keywords: row.Keywords?.trim() || '',
                            difficulty: difficulty as 'Meadows' | 'Badlands' | 'Mountains',
                            guildId: activeGuild.id || 'primary'
                        });
                        if (result.success) {
                            questionsAdded++;
                        } else {
                            questionsFailed++;
                        }
                    } catch (e) {
                        questionsFailed++;
                    }
                }

                toast({
                    title: 'CSV Import Complete',
                    description: `${questionsAdded} questions were added. ${questionsFailed} rows failed to import.`
                });
                setIsUploadingCsv(false);
            },
            error: (error: any) => {
                toast({ variant: 'destructive', title: 'CSV Parsing Error', description: error.message });
                setIsUploadingCsv(false);
            }
        });
        event.target.value = ''; // Reset file input
    };


    const renderQuestionTable = (difficulty: PatrolQuestion['difficulty']) => {
        const filtered = questions.filter(q => {
            const questionGuildId = q.guildId || 'primary';
            const currentGuildId = activeGuild?.id || 'primary';
            return q.difficulty === difficulty && questionGuildId === currentGuildId;
        });

        return (
             <Card>
                <CardHeader className="flex flex-row items-center justify-between py-2 px-4 border-b">
                    <h4 className="font-bold">{difficulty} Questions ({filtered.length})</h4>
                    <AlertDialog>
                        <AlertDialogTrigger asChild>
                            <Button variant="outline" size="sm" disabled={filtered.length === 0}><Trash2 className="mr-2 h-4 w-4"/> Delete All</Button>
                        </AlertDialogTrigger>
                        <AlertDialogContent>
                            <AlertDialogHeader>
                                <AlertDialogTitle>Delete all {difficulty} questions for this guild?</AlertDialogTitle>
                                <AlertDialogDescription>This action cannot be undone.</AlertDialogDescription>
                            </AlertDialogHeader>
                            <AlertDialogFooter>
                                <AlertDialogCancel>Cancel</AlertDialogCancel>
                                <AlertDialogAction onClick={() => setDifficultyToDelete(difficulty)}>Confirm</AlertDialogAction>
                            </AlertDialogFooter>
                        </AlertDialogContent>
                    </AlertDialog>
                </CardHeader>
                <CardContent className="p-2">
                     <Table>
                        <TableHeader>
                            <TableRow>
                                <TableHead className="w-[40%]">Question</TableHead>
                                <TableHead className="w-[40%]">Ideal Answer</TableHead>
                                <TableHead className="text-right w-[20%]">Actions</TableHead>
                            </TableRow>
                        </TableHeader>
                        <TableBody>
                            {filtered.length === 0 && (
                                <TableRow>
                                    <TableCell colSpan={3} className="text-center text-muted-foreground">No questions for this difficulty in this guild.</TableCell>
                                </TableRow>
                            )}
                            {filtered.map(q => (
                                <TableRow key={q.id}>
                                    <TableCell className="whitespace-pre-wrap">{q.text}</TableCell>
                                    <TableCell className="whitespace-pre-wrap">{q.idealAnswer}</TableCell>
                                    <TableCell className="text-right">
                                        <Button variant="ghost" size="icon" onClick={() => { setEditingQuestion(q); setIsQuestionEditorOpen(true); }}><Edit className="h-4 w-4" /></Button>
                                        <Button variant="ghost" size="icon" onClick={() => setQuestionToDelete(q)}><Trash2 className="h-4 w-4 text-destructive" /></Button>
                                    </TableCell>
                                </TableRow>
                            ))}
                        </TableBody>
                    </Table>
                </CardContent>
            </Card>
        )
    };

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
            <QuestionEditor isOpen={isQuestionEditorOpen} onOpenChange={setIsQuestionEditorOpen} question={editingQuestion} onSave={handleSaveQuestion} isSaving={isSaving} />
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
            <AlertDialog open={!!difficultyToDelete} onOpenChange={() => setDifficultyToDelete(null)}>
                <AlertDialogContent>
                    <AlertDialogHeader>
                        <AlertDialogTitle>Are you absolutely sure?</AlertDialogTitle>
                        <AlertDialogDescription>
                            This will permanently delete all questions from the {difficultyToDelete} section for the current guild. This action cannot be undone.
                        </AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                        <AlertDialogCancel>Cancel</AlertDialogCancel>
                        <AlertDialogAction onClick={handleClearDifficulty} disabled={isSaving} className="bg-destructive hover:bg-destructive/90">
                            {isSaving ? <Loader2 className="mr-2 h-4 w-4 animate-spin"/> : 'Yes, Delete All'}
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
                                
                                <Card>
                                    <CardHeader><CardTitle>XP & Gold Rewards by Difficulty</CardTitle></CardHeader>
                                    <CardContent className="grid grid-cols-1 md:grid-cols-3 gap-4">
                                        <div className="p-2 border rounded-md space-y-2">
                                            <h4 className="font-semibold text-center">Meadows</h4>
                                            <div className="space-y-1">
                                                <Label htmlFor="xp-meadows">XP Reward</Label>
                                                <Input id="xp-meadows" type="number" value={settings.rewards.meadows.xp} onChange={e => handleSettingsChange('rewards', { key: 'meadows.xp', value: Number(e.target.value)})} />
                                            </div>
                                            <div className="space-y-1">
                                                <Label htmlFor="gold-meadows">Gold Reward</Label>
                                                <Input id="gold-meadows" type="number" value={settings.rewards.meadows.gold} onChange={e => handleSettingsChange('rewards', { key: 'meadows.gold', value: Number(e.target.value)})} />
                                            </div>
                                        </div>
                                         <div className="p-2 border rounded-md space-y-2">
                                            <h4 className="font-semibold text-center">Badlands</h4>
                                            <div className="space-y-1">
                                                <Label htmlFor="xp-badlands">XP Reward</Label>
                                                <Input id="xp-badlands" type="number" value={settings.rewards.badlands.xp} onChange={e => handleSettingsChange('rewards', { key: 'badlands.xp', value: Number(e.target.value)})} />
                                            </div>
                                            <div className="space-y-1">
                                                <Label htmlFor="gold-badlands">Gold Reward</Label>
                                                <Input id="gold-badlands" type="number" value={settings.rewards.badlands.gold} onChange={e => handleSettingsChange('rewards', { key: 'badlands.gold', value: Number(e.target.value)})} />
                                            </div>
                                        </div>
                                         <div className="p-2 border rounded-md space-y-2">
                                            <h4 className="font-semibold text-center">Mountains</h4>
                                            <div className="space-y-1">
                                                <Label htmlFor="xp-mountains">XP Reward</Label>
                                                <Input id="xp-mountains" type="number" value={settings.rewards.mountains.xp} onChange={e => handleSettingsChange('rewards', { key: 'mountains.xp', value: Number(e.target.value)})} />
                                            </div>
                                            <div className="space-y-1">
                                                <Label htmlFor="gold-mountains">Gold Reward</Label>
                                                <Input id="gold-mountains" type="number" value={settings.rewards.mountains.gold} onChange={e => handleSettingsChange('rewards', { key: 'mountains.gold', value: Number(e.target.value)})} />
                                            </div>
                                        </div>
                                    </CardContent>
                                </Card>

                                <Card>
                                    <CardHeader>
                                        <CardTitle>Score-Based Performance Bonuses</CardTitle>
                                        <CardDescription>
                                            Reward students with bonus XP and Gold based on their average score for a completed patrol. The bonus is a percentage of the base reward.
                                        </CardDescription>
                                    </CardHeader>
                                    <CardContent className="space-y-4">
                                        <div className="flex items-center space-x-2">
                                            <Switch 
                                                id="score-bonus-enabled"
                                                checked={settings.scoreBonuses?.isEnabled}
                                                onCheckedChange={(checked) => handleSettingsChange('scoreBonuses', { key: 'isEnabled', value: checked })}
                                            />
                                            <Label htmlFor="score-bonus-enabled" className="text-base font-semibold">Enable Score Bonuses</Label>
                                        </div>
                                        {settings.scoreBonuses?.isEnabled && (
                                            <div className="space-y-4 pt-4 border-t animate-in fade-in-50">
                                                <div className="grid grid-cols-1 md:grid-cols-2 gap-x-6 gap-y-4">
                                                    <div className="space-y-1">
                                                        <Label htmlFor="bonus-60-70">60-69% Score Bonus (%)</Label>
                                                        <Input id="bonus-60-70" type="number" value={settings.scoreBonuses.bonus60to70} onChange={e => handleSettingsChange('scoreBonuses', { key: 'bonus60to70', value: Number(e.target.value)})} />
                                                    </div>
                                                    <div className="space-y-1">
                                                        <Label htmlFor="bonus-70-80">70-79% Score Bonus (%)</Label>
                                                        <Input id="bonus-70-80" type="number" value={settings.scoreBonuses.bonus70to80} onChange={e => handleSettingsChange('scoreBonuses', { key: 'bonus70to80', value: Number(e.target.value)})} />
                                                    </div>
                                                    <div className="space-y-1">
                                                        <Label htmlFor="bonus-80-90">80-89% Score Bonus (%)</Label>
                                                        <Input id="bonus-80-90" type="number" value={settings.scoreBonuses.bonus80to90} onChange={e => handleSettingsChange('scoreBonuses', { key: 'bonus80to90', value: Number(e.target.value)})} />
                                                    </div>
                                                    <div className="space-y-1">
                                                        <Label htmlFor="bonus-90-99">90-99% Score Bonus (%)</Label>
                                                        <Input id="bonus-90-99" type="number" value={settings.scoreBonuses.bonus90to99} onChange={e => handleSettingsChange('scoreBonuses', { key: 'bonus90to99', value: Number(e.target.value)})} />
                                                    </div>
                                                    <div className="space-y-1 md:col-span-2">
                                                        <Label htmlFor="bonus-100">100% (Perfect) Score Bonus (%)</Label>
                                                        <Input id="bonus-100" type="number" value={settings.scoreBonuses.bonus100} onChange={e => handleSettingsChange('scoreBonuses', { key: 'bonus100', value: Number(e.target.value)})} />
                                                    </div>
                                                </div>
                                            </div>
                                        )}
                                    </CardContent>
                                </Card>
                                
                                <Card>
                                    <CardHeader><CardTitle className="flex items-center gap-2"><Music /> Patrol Music</CardTitle></CardHeader>
                                    <CardContent className="grid grid-cols-1 md:grid-cols-3 gap-4">
                                        {(['meadows', 'badlands', 'mountains'] as const).map((difficulty) => {
                                            const fileState = difficulty === 'meadows' ? meadowsMusicFile : difficulty === 'badlands' ? badlandsMusicFile : mountainsMusicFile;
                                            const setFileState = difficulty === 'meadows' ? setMeadowsMusicFile : difficulty === 'badlands' ? setBadlandsMusicFile : setMountainsMusicFile;

                                            return (
                                                <div key={difficulty} className="space-y-2 p-2 border rounded-md bg-secondary/50">
                                                    <Label htmlFor={`music-${difficulty}`} className="capitalize font-semibold">{difficulty}</Label>
                                                    <Input id={`music-${difficulty}`} type="file" accept="audio/*" onChange={(e) => setFileState(e.target.files?.[0] || null)} disabled={isUploadingMusic === difficulty} />
                                                    <Button onClick={() => handleMusicUpload(difficulty, fileState)} disabled={!fileState || !!isUploadingMusic}>
                                                        {isUploadingMusic === difficulty ? <Loader2 className="h-4 w-4 animate-spin"/> : <Upload className="h-4 w-4"/>} Upload
                                                    </Button>
                                                    {settings.music?.[difficulty as keyof typeof settings.music] && <audio src={settings.music[difficulty as keyof typeof settings.music]} controls className="w-full mt-2" />}
                                                </div>
                                            );
                                        })}
                                    </CardContent>
                                </Card>
                                
                                 <Card>
                                    <CardHeader><CardTitle>AI Grader Settings</CardTitle></CardHeader>
                                    <CardContent className="space-y-4">
                                         <div className="space-y-2 max-w-xs">
                                            <Label htmlFor="ai-sensitivity">Grading Sensitivity</Label>
                                            <Select value={settings.aiGradingSensitivity} onValueChange={(v) => handleSettingsChange('aiGradingSensitivity', v)}>
                                                <SelectTrigger><SelectValue/></SelectTrigger>
                                                <SelectContent>
                                                    <SelectItem value="Lenient">Lenient (Forgiving of typos/grammar)</SelectItem>
                                                    <SelectItem value="Standard">Standard (Balanced)</SelectItem>
                                                    <SelectItem value="Strict">Strict (Requires precise answers)</SelectItem>
                                                    <SelectItem value="Expert">Expert (AI Judgment)</SelectItem>
                                                </SelectContent>
                                            </Select>
                                        </div>
                                    </CardContent>
                                </Card>

                                <Card>
                                    <CardHeader><CardTitle>Loot Drop Configuration</CardTitle></CardHeader>
                                    <CardContent className="grid grid-cols-1 md:grid-cols-5 gap-4 items-end">
                                         <div className="space-y-2">
                                            <Label htmlFor="loot-chance">Drop Chance (%)</Label>
                                            <Input id="loot-chance" type="number" min="0" max="100" value={settings.loot.dropChance} onChange={e => handleSettingsChange('loot', { key: 'dropChance', value: Number(e.target.value)})} />
                                        </div>
                                         <div className="space-y-2">
                                            <Label htmlFor="gold-min">Min Gold Bonus (%)</Label>
                                            <Input id="gold-min" type="number" value={settings.loot.goldBonusMin} onChange={e => handleSettingsChange('loot', { key: 'goldBonusMin', value: Number(e.target.value)})} />
                                        </div>
                                         <div className="space-y-2">
                                            <Label htmlFor="gold-max">Max Gold Bonus (%)</Label>
                                            <Input id="gold-max" type="number" value={settings.loot.goldBonusMax} onChange={e => handleSettingsChange('loot', { key: 'goldBonusMax', value: Number(e.target.value)})} />
                                        </div>
                                         <div className="space-y-2">
                                            <Label htmlFor="xp-min">Min XP Bonus (%)</Label>
                                            <Input id="xp-min" type="number" value={settings.loot.xpBonusMin} onChange={e => handleSettingsChange('loot', { key: 'xpBonusMin', value: Number(e.target.value)})} />
                                        </div>
                                         <div className="space-y-2">
                                            <Label htmlFor="xp-max">Max XP Bonus (%)</Label>
                                            <Input id="xp-max" type="number" value={settings.loot.xpBonusMax} onChange={e => handleSettingsChange('loot', { key: 'xpBonusMax', value: Number(e.target.value)})} />
                                        </div>
                                    </CardContent>
                                </Card>

                            </CardContent>
                            <CardFooter>
                                <Button onClick={handleSaveSettings} disabled={isSaving}>
                                    {isSaving ? <Loader2 className="mr-2 h-4 w-4 animate-spin"/> : <Save className="mr-2 h-4 w-4" />}
                                    Save Settings
                                </Button>
                            </CardFooter>
                        </Card>
                         <Card>
                            <CardHeader>
                                <div className="flex justify-between items-center">
                                    <CardTitle className="flex items-center gap-2"><Dna /> Patrol Question Bank for {activeGuild?.name}</CardTitle>
                                    <div className="flex gap-2">
                                        <Button onClick={() => { setEditingQuestion(null); setIsQuestionEditorOpen(true); }}><PlusCircle className="mr-2 h-4 w-4" /> Add Question</Button>
                                        <AlertDialog>
                                            <AlertDialogTrigger asChild>
                                                <Button variant="destructive" disabled={questions.length === 0}><Trash2 className="mr-2 h-4 w-4"/> Delete All</Button>
                                            </AlertDialogTrigger>
                                            <AlertDialogContent>
                                                <AlertDialogHeader>
                                                    <AlertDialogTitle>Are you absolutely sure?</AlertDialogTitle>
                                                    <AlertDialogDescription>This will delete ALL patrol questions from ALL difficulty levels. This action cannot be undone.</AlertDialogDescription>
                                                </AlertDialogHeader>
                                                <AlertDialogFooter>
                                                    <AlertDialogCancel>Cancel</AlertDialogCancel>
                                                    <AlertDialogAction onClick={handleClearAll} disabled={isClearingAll}>
                                                        {isClearingAll ? <Loader2 className="mr-2 h-4 w-4 animate-spin"/> : 'Yes, Delete All'}
                                                    </AlertDialogAction>
                                                </AlertDialogFooter>
                                            </AlertDialogContent>
                                        </AlertDialog>
                                    </div>
                                </div>
                                <CardDescription>Manage the questions students will encounter on patrol.</CardDescription>
                            </CardHeader>
                            <CardContent>
                                <Card className="p-6 bg-background/30 mb-6">
                                    <h3 className="text-xl font-semibold flex items-center gap-2 mb-4"><Upload className="text-primary" /> Upload Questions via CSV</h3>
                                    <div className="flex items-center gap-2">
                                        <Label htmlFor="csv-upload" className={cn(buttonVariants({ variant: 'default' }), "cursor-pointer")}>
                                            <Upload className="mr-2 h-4 w-4" />
                                            Upload CSV File
                                        </Label>
                                        <Input id="csv-upload" type="file" accept=".csv" onChange={handleFileUpload} className="hidden" disabled={isUploadingCsv}/>
                                        <a href="/patrol-questions-template.csv" className={cn(buttonVariants({ variant: 'link' }))} download>
                                            Download Template
                                        </a>
                                        {isUploadingCsv && <Loader2 className="h-5 w-5 animate-spin" />}
                                    </div>
                                </Card>
                                <Card className="p-6 bg-background/30">
                                    <h3 className="text-xl font-semibold flex items-center gap-2 mb-4"><Sparkles className="text-primary" /> Generate Questions with the Oracle</h3>
                                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                        <div className="space-y-2">
                                            <Label htmlFor="ai-subject">Subject / Topic</Label>
                                            <Input id="ai-subject" placeholder="e.g. Photosynthesis" value={aiSubject} onChange={(e) => setAiSubject(e.target.value)} disabled={isGeneratingQuestions} />
                                        </div>
                                        <div className="space-y-2">
                                            <Label htmlFor="ai-grade">Grade Level</Label>
                                            <Select onValueChange={setAiGradeLevel} value={aiGradeLevel} disabled={isGeneratingQuestions}>
                                                <SelectTrigger id="ai-grade"><SelectValue placeholder="Choose a grade..." /></SelectTrigger>
                                                <SelectContent>{gradeLevels.map(g => <SelectItem key={g} value={g}>{g}</SelectItem>)}</SelectContent>
                                            </Select>
                                        </div>
                                         <div className="space-y-2">
                                            <Label htmlFor="ai-difficulty">Difficulty to Assign</Label>
                                            <Select onValueChange={(v) => setAiDifficulty(v as any)} value={aiDifficulty} disabled={isGeneratingQuestions}>
                                                <SelectTrigger id="ai-difficulty"><SelectValue /></SelectTrigger>
                                                <SelectContent>
                                                    <SelectItem value="Meadows">Meadows</SelectItem>
                                                    <SelectItem value="Badlands">Badlands</SelectItem>
                                                    <SelectItem value="Mountains">Mountains</SelectItem>
                                                </SelectContent>
                                            </Select>
                                        </div>
                                         <div className="space-y-2">
                                            <Label htmlFor="ai-num-questions">Number of Questions (1-5)</Label>
                                            <Input id="ai-num-questions" type="number" min="1" max="5" value={aiNumQuestions} onChange={(e) => setAiNumQuestions(e.target.value)} disabled={isGeneratingQuestions}/>
                                        </div>
                                    </div>
                                    <Button onClick={handleGenerateQuestions} disabled={isGeneratingQuestions || !aiSubject || !aiGradeLevel} className="mt-4">
                                        {isGeneratingQuestions ? <Loader2 className="mr-2 h-4 w-4 animate-spin"/> : <Sparkles className="mr-2 h-4 w-4" />}
                                        Consult the Oracle
                                    </Button>
                                </Card>
                                <Tabs defaultValue="Meadows" className="mt-6">
                                    <TabsList className="grid w-full grid-cols-3">
                                        <TabsTrigger value="Meadows">The Meadows</TabsTrigger>
                                        <TabsTrigger value="Badlands">The Badlands</TabsTrigger>
                                        <TabsTrigger value="Mountains">The Mountains</TabsTrigger>
                                    </TabsList>
                                    <TabsContent value="Meadows" className="mt-4">{renderQuestionTable('Meadows')}</TabsContent>
                                    <TabsContent value="Badlands" className="mt-4">{renderQuestionTable('Badlands')}</TabsContent>
                                    <TabsContent value="Mountains" className="mt-4">{renderQuestionTable('Mountains')}</TabsContent>
                                </Tabs>
                            </CardContent>
                        </Card>
                    </div>
                </main>
            </div>
        </>
    );
}
