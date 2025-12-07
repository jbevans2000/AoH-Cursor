
'use client';

import { useState, useEffect, Suspense, useMemo, useRef } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { TeacherHeader } from '@/components/teacher/teacher-header';
import { Button, buttonVariants } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { ArrowLeft, PlusCircle, Trash2, Eye, GitBranch, Loader2, Save, Sparkles, Image as ImageIcon, Upload, X, Music, Library, BookCopy, ArrowRight, Star, Coins } from 'lucide-react';
import { doc, setDoc, addDoc, collection, getDocs, serverTimestamp, query, orderBy, where, updateDoc, getDoc } from 'firebase/firestore';
import { db, auth, app } from '@/lib/firebase';
import { getStorage, ref, uploadBytes, getDownloadURL } from 'firebase/storage';
import { useToast } from '@/hooks/use-toast';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { QuestHub, Chapter, QuizQuestion, Quiz, Company, LessonPart } from '@/lib/quests';
import { Skeleton } from '@/components/ui/skeleton';
import Image from 'next/image';
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import RichTextEditor from '@/components/teacher/rich-text-editor';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { v4 as uuidv4 } from 'uuid';
import { cn } from '@/lib/utils';
import { MapGallery } from '@/components/teacher/map-gallery';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import { Switch } from '@/components/ui/switch';
import { generateStory } from '@/ai/flows/story-generator';
import { Checkbox } from '@/components/ui/checkbox';
import { generateQuestions } from '@/ai/flows/question-generator';
import { generateQuestionsFromText } from '@/ai/flows/generate-questions-from-text';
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
import { Textarea } from '@/components/ui/textarea';
import type { Editor as TinyMCEEditor } from 'tinymce';
import { useGuild } from '@/context/GuildContext';
import Papa from 'papaparse';


const gradeLevels = ['Kindergarten', '1st Grade', '2nd Grade', '3rd Grade', '4th Grade', '5th Grade', '6th Grade', '7th Grade', '8th Grade', '9th Grade', '10th Grade', '11th Grade', '12th Grade'];

// A reusable component for the image upload fields
const ImageUploader = ({ label, onUploadSuccess, teacherUid, storagePath, onGalleryOpen }: {
  label: string;
  onUploadSuccess: (url: string) => void;
  teacherUid: string;
  storagePath: string;
  onGalleryOpen?: () => void;
}) => {
    const { toast } = useToast();
    const [file, setFile] = useState<File | null>(null);
    const [isUploading, setIsUploading] = useState(false);

    const handleUpload = async () => {
        if (!file || !teacherUid) {
            toast({ variant: 'destructive', title: 'No File Selected' });
            return;
        }
        setIsUploading(true);
        try {
            const storage = getStorage(app);
            const imageId = uuidv4();
            const fullStoragePath = `${storagePath}/${teacherUid}/${imageId}`;
            const storageRef = ref(storage, fullStoragePath);
            await uploadBytes(storageRef, file);
            const downloadUrl = await getDownloadURL(storageRef);
            onUploadSuccess(downloadUrl);
            toast({ title: 'Upload Successful!', description: `${label} image has been updated.` });
        } catch (error) {
            console.error("Error uploading image:", error);
            toast({ variant: 'destructive', title: 'Upload Failed' });
        } finally {
            setIsUploading(false);
            setFile(null);
        }
    };

    return (
        <div className="space-y-2 p-3 border rounded-md">
            <Label className="text-base font-medium">{label}</Label>
            <div className="flex items-center gap-2 flex-wrap">
                <Label htmlFor={`upload-${label}`} className={cn(buttonVariants({ variant: 'outline' }), "cursor-pointer")}>
                    <Upload className="mr-2 h-4 w-4" />
                    Choose File
                </Label>
                <Input id={`upload-${label}`} type="file" accept="image/*" onChange={(e) => setFile(e.target.files ? e.target.files[0] : null)} className="hidden" disabled={isUploading}/>
                {onGalleryOpen && (
                     <Button variant="outline" onClick={onGalleryOpen}>
                        <Library className="mr-2 h-4 w-4" /> Choose From Library
                    </Button>
                )}
                {file && (
                    <>
                        <Button onClick={handleUpload} disabled={!file || isUploading}>
                            {isUploading ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Upload className="mr-2 h-4 w-4" />}
                            Upload
                        </Button>
                        <Button variant="ghost" size="icon" onClick={() => setFile(null)}><X className="h-4 w-4" /></Button>
                    </>
                )}
            </div>
            {file && <p className="text-sm text-muted-foreground">Selected: {file.name}</p>}
        </div>
    );
};


function NewQuestForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { toast } = useToast();
  const [isSaving, setIsSaving] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const defaultWorldMap = "https://firebasestorage.googleapis.com/v0/b/academy-heroes-mziuf.firebasestorage.app/o/Map%20Images%2FWorld%20Map.JPG?alt=media&token=2d88af7d-a54c-4f34-b4c7-1a7c04485b8b";
  const [teacher, setTeacher] = useState<User | null>(null);
  const [teacherData, setTeacherData] = useState<{sagas?: string[], worldMapUrl?: string}>({});
  const [isHubOnlyMode, setIsHubOnlyMode] = useState(false);

  // Editor Refs
  const storyContentEditorRef = useRef<TinyMCEEditor | null>(null);
  const storyAdditionalContentEditorRef = useRef<TinyMCEEditor | null>(null);

  // State for AI generator
  const [isGeneratingStory, setIsGeneratingStory] = useState(false);
  const [isGalleryOpen, setIsGalleryOpen] = useState(false);
  
  // AI Question Generation State
  const [aiSubject, setAiSubject] = useState('');
  const [aiGradeLevel, setAiGradeLevel] = useState('');
  const [aiNumQuestions, setAiNumQuestions] = useState<number | string>(5);
  const [isGeneratingQuestions, setIsGeneratingQuestions] = useState(false);

  // State for Hubs and Companies
  const [hubs, setHubs] = useState<QuestHub[]>([]);
  const [chaptersInHub, setChaptersInHub] = useState<Chapter[]>([]);
  const [companies, setCompanies] = useState<Company[]>([]);
  
  // State for the new Hub creator
  const [selectedHubId, setSelectedHubId] = useState('');
  const [newHubName, setNewHubName] = useState('');
  const [newHubMapUrl, setNewHubMapUrl] = useState('');
  const [newHubOrder, setNewHubOrder] = useState<number>(1);
  const [hubCoordinates, setHubCoordinates] = useState({ x: 50, y: 50 });
  const [hubIsVisibleToAll, setHubIsVisibleToAll] = useState(true);
  const [hubAssignedCompanyIds, setHubAssignedCompanyIds] = useState<string[]>([]);
  const [newHubType, setNewHubType] = useState<'standard' | 'sidequest'>('standard');
  const [hubAreRewardsEnabled, setHubAreRewardsEnabled] = useState(false);
  const [hubRewardXp, setHubRewardXp] = useState<number | ''>(0);
  const [hubRewardGold, setHubRewardGold] = useState<number | ''>(0);

  // State for the new Chapter creator
  const [isChapterActive, setIsChapterActive] = useState(true);
  const [chapterTitle, setChapterTitle] = useState('');
  const [chapterNumber, setChapterNumber] = useState<number | ''>('');
  const [storyContent, setStoryContent] = useState('');
  const [mainImageUrl, setMainImageUrl] = useState('');
  const [videoUrl, setVideoUrl] = useState('');
  const [decorativeImageUrl1, setDecorativeImageUrl1] = useState('');
  const [decorativeImageUrl2, setDecorativeImageUrl2] = useState('');
  const [storyAdditionalContent, setStoryAdditionalContent] = useState('');
  
  // New lesson parts state
  const [lessonParts, setLessonParts] = useState<LessonPart[]>([{ id: uuidv4(), content: '' }]);
  const [currentLessonPartIndex, setCurrentLessonPartIndex] = useState(0);

  const [chapterCoordinates, setChapterCoordinates] = useState({ x: 50, y: 50 });
  
  // State for the Quiz
  const [quizQuestions, setQuizQuestions] = useState<QuizQuestion[]>([]);
  const [requirePassing, setRequirePassing] = useState(true);
  const [passingScore, setPassingScore] = useState(80);
  const [includeInDailyTraining, setIncludeInDailyTraining] = useState(true);

  // State for question image uploads
  const [uploadingQuestionImage, setUploadingQuestionImage] = useState<string | number | null>(null);
  
  const { activeGuild } = useGuild();
  const [mainTeacherUid, setMainTeacherUid] = useState<string | null>(null);

  const worldMapUrl = useMemo(() => {
    return activeGuild?.worldMapUrl || teacherData.worldMapUrl || defaultWorldMap;
  }, [activeGuild, teacherData]);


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
    setIsHubOnlyMode(searchParams.get('hubOnly') === 'true');
    const fetchInitialData = async () => {
        setIsLoading(true);
        try {
            // Fetch Hubs
            const hubsQuery = query(collection(db, 'teachers', mainTeacherUid, 'questHubs'), orderBy('hubOrder'));
            const hubsSnapshot = await getDocs(hubsQuery);
            const hubsData = hubsSnapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as QuestHub));
            setHubs(hubsData);
            
            // Filter hubs by active guild to determine the next order number
            const filteredHubs = hubsData.filter(hub => {
                if (activeGuild?.isPrimary) {
                    return !hub.guildId || hub.guildId === 'primary';
                }
                return hub.guildId === activeGuild?.id;
            });
            const standardHubsInGuild = filteredHubs.filter(h => h.hubType !== 'sidequest');
            setNewHubOrder(standardHubsInGuild.length + 1);
            
            // Fetch Companies
            const companiesQuery = collection(db, 'teachers', mainTeacherUid, 'companies');
            const companiesSnapshot = await getDocs(companiesQuery);
            setCompanies(companiesSnapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as Company)));

            // Fetch Teacher's custom world map for fallback
            const teacherRef = doc(db, 'teachers', mainTeacherUid);
            const teacherSnap = await getDoc(teacherRef);
            if (teacherSnap.exists()) {
                setTeacherData(teacherSnap.data() as { sagas?: string[], worldMapUrl?: string });
            }
            
            const preselectedHubId = searchParams.get('hubId');
            if(preselectedHubId) {
                setSelectedHubId(preselectedHubId);
            }

        } catch (error) {
            console.error("Error fetching initial data: ", error);
        } finally {
            setIsLoading(false);
        }
    };
    fetchInitialData();
  }, [mainTeacherUid, toast, searchParams, activeGuild]);

  useEffect(() => {
    if (!selectedHubId || selectedHubId === 'new' || !mainTeacherUid) {
      setChaptersInHub([]);
      return;
    }
    const fetchChaptersForHub = async () => {
        const q = query(collection(db, 'teachers', mainTeacherUid, 'chapters'), where('hubId', '==', selectedHubId));
        const snapshot = await getDocs(q);
        const chaptersData = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as Chapter));
        chaptersData.sort((a, b) => a.chapterNumber - b.chapterNumber); // Sort client-side
        setChaptersInHub(chaptersData);
        setChapterNumber(chaptersData.length + 1);
    };
    fetchChaptersForHub();
  }, [selectedHubId, mainTeacherUid]);

  useEffect(() => {
    if (storyContentEditorRef.current && storyContent !== storyContentEditorRef.current.getContent()) {
      storyContentEditorRef.current.setContent(storyContent);
    }
  }, [storyContent]);

  useEffect(() => {
    if (storyAdditionalContentEditorRef.current && storyAdditionalContent !== storyAdditionalContentEditorRef.current.getContent()) {
      storyAdditionalContentEditorRef.current.setContent(storyAdditionalContent);
    }
  }, [storyAdditionalContent]);
  
  const handleMapDrag = (e: React.MouseEvent<HTMLDivElement, MouseEvent>, type: 'hub' | 'chapter') => {
    const map = e.currentTarget;
    const rect = map.getBoundingClientRect();

    const updatePosition = (moveEvent: MouseEvent) => {
        const x = ((moveEvent.clientX - rect.left) / rect.width) * 100;
        const y = ((moveEvent.clientY - rect.top) / rect.height) * 100;
        
        if (type === 'hub') {
            setHubCoordinates({ x, y });
        } else {
            setChapterCoordinates({ x, y });
        }
    };

    const stopDragging = () => {
        document.removeEventListener('mousemove', updatePosition);
        document.removeEventListener('mouseup', stopDragging);
    };

    document.addEventListener('mousemove', updatePosition);
    document.addEventListener('mouseup', stopDragging);
  };
  
  const selectedHub = hubs.find(h => h.id === selectedHubId);
  const hubMapUrl = selectedHub ? selectedHub.worldMapUrl : newHubMapUrl;
  
    const handleLessonPartChange = (index: number, content: string) => {
        const newParts = [...lessonParts];
        newParts[index] = { ...newParts[index], content };
        setLessonParts(newParts);
    };

    const handleAddLessonPart = () => {
        const newPart: LessonPart = { id: uuidv4(), content: '' };
        setLessonParts(prev => [...prev, newPart]);
        setCurrentLessonPartIndex(lessonParts.length); // Switch to the new part
    };

    const handleDeleteLessonPart = (index: number) => {
        if (lessonParts.length > 1) {
            setLessonParts(prev => prev.filter((_, i) => i !== index));
            setCurrentLessonPartIndex(Math.max(0, index - 1));
        } else {
            toast({ variant: 'destructive', title: 'Cannot Delete', description: 'A lesson must have at least one part.' });
        }
    };

    const handleAddQuizQuestion = () => {
        setQuizQuestions(prev => [...prev, { id: uuidv4(), text: '', answers: ['', '', '', ''], correctAnswer: [], questionType: 'single' }]);
    };
    
    const handleQuizQuestionChange = (id: string, field: 'text' | 'questionType' | 'imageUrl', value: string) => {
        setQuizQuestions(prev => prev.map(q => {
            if (q.id === id) {
                const updatedQ: QuizQuestion = { ...q, [field]: value as any };
                // If question type changes to/from True/False, adjust answers
                if (field === 'questionType') {
                    if (value === 'true-false') {
                        updatedQ.answers = ['True', 'False'];
                        updatedQ.correctAnswer = []; // Reset correct answer
                    } else if (q.questionType === 'true-false') {
                        updatedQ.answers = ['', '', '', ''];
                        updatedQ.correctAnswer = [];
                    }
                }
                return updatedQ;
            }
            return q;
        }));
    };

    const handleQuizAnswerChange = (qId: string, aIndex: number, text: string) => {
        setQuizQuestions(prev => prev.map(q => q.id === qId ? { ...q, answers: q.answers.map((a, i) => i === aIndex ? text : a) } : q));
    };
    
    const handleCorrectQuizAnswerChange = (qId: string, aIndex: number) => {
        setQuizQuestions(prev => prev.map(q => {
            if (q.id === qId) {
                if (q.questionType === 'single' || q.questionType === 'true-false') {
                    return { ...q, correctAnswer: [aIndex] };
                } else { // multiple
                    const newCorrectAnswers = q.correctAnswer.includes(aIndex)
                        ? q.correctAnswer.filter(i => i !== aIndex)
                        : [...q.correctAnswer, aIndex];
                    return { ...q, correctAnswer: newCorrectAnswers.sort((a,b) => a-b) };
                }
            }
            return q;
        }));
    };
    
    const handleAddAnswerChoice = (qId: string) => {
        setQuizQuestions(prev => prev.map(q => q.id === qId ? { ...q, answers: [...q.answers, ''] } : q));
    }

    const handleRemoveAnswerChoice = (qId: string, aIndex: number) => {
        setQuizQuestions(prev => prev.map(q => {
            if (q.id === qId && q.answers.length > 2) {
                const newAnswers = q.answers.filter((_, i) => i !== aIndex);
                // Also adjust correct answers if the removed one was selected
                const newCorrectAnswer = q.correctAnswer.filter(i => i !== aIndex).map(i => i > aIndex ? i - 1 : i);
                return { ...q, answers: newAnswers, correctAnswer: newCorrectAnswer };
            }
            return q;
        }));
    };

    const handleRemoveQuizQuestion = (id: string) => {
        setQuizQuestions(prev => prev.filter(q => q.id !== id));
    };

    const handleQuestionImageUpload = async (questionId: string | number, file: File) => {
        if (!mainTeacherUid) return;
        setUploadingQuestionImage(questionId);
        try {
            const storage = getStorage(app);
            const imageId = uuidv4();
            const storageRef = ref(storage, `quest-question-images/${mainTeacherUid}/${imageId}`);
            await uploadBytes(storageRef, file);
            const downloadUrl = await getDownloadURL(storageRef);
            handleQuizQuestionChange(String(questionId), 'imageUrl', downloadUrl);
        } catch (error) {
            toast({ variant: 'destructive', title: 'Upload Failed', description: 'Could not upload the question image.' });
        } finally {
            setUploadingQuestionImage(null);
        }
    };

  const handleGenerateStory = async () => {
    setIsGeneratingStory(true);
    try {
        const result = await generateStory();
        setChapterTitle(result.title);
        setStoryContent(result.storyContent);
        toast({ title: "Story Generated!", description: "The Oracle has provided a new tale for your heroes." });
    } catch (error: any) {
        toast({ variant: 'destructive', title: 'Generation Failed', description: 'The Oracle is silent. Please try again.' });
    } finally {
        setIsGeneratingStory(false);
    }
  }
  
  const handleGenerateQuestions = async () => {
    if (!aiSubject || !aiGradeLevel || !aiNumQuestions) {
        toast({ variant: 'destructive', title: 'Missing Info', description: 'Please provide a subject, grade, and number of questions.' });
        return;
    }
    setIsGeneratingQuestions(true);
    try {
        const result = await generateQuestions({
            subject: aiSubject,
            gradeLevel: aiGradeLevel,
            numQuestions: Number(aiNumQuestions)
        });
        const newQuestions: QuizQuestion[] = result.questions.map(q => ({
            id: uuidv4(),
            text: q.questionText,
            answers: q.answers,
            correctAnswer: [q.correctAnswerIndex],
            questionType: 'single'
        }));
        
        setQuizQuestions(prev => [...prev, ...newQuestions]);
        toast({ title: 'Questions Generated!', description: `${newQuestions.length} questions have been added to the quiz.` });

    } catch (error: any) {
        toast({ variant: 'destructive', title: 'Generation Failed', description: error.message });
    } finally {
        setIsGeneratingQuestions(false);
    }
  }

  const handleGenerateQuestionsFromText = async () => {
        if (!aiNumQuestions) {
            toast({ variant: 'destructive', title: 'Missing Info', description: 'Please enter the number of questions to generate.' });
            return;
        }
        const lessonText = lessonParts.map(part => part.content).join('\\n\\n');
        if (!lessonText.trim()) {
             toast({ variant: 'destructive', title: 'No Content', description: 'There is no lesson content to generate questions from.' });
            return;
        }
        setIsGeneratingQuestions(true);
         try {
            const result = await generateQuestionsFromText({
                lessonContent: lessonText,
                numQuestions: Number(aiNumQuestions),
            });
            const newQuestions: QuizQuestion[] = result.questions.map(q => ({
                id: uuidv4(),
                text: q.questionText,
                answers: q.answers,
                correctAnswer: [q.correctAnswerIndex],
                questionType: 'single'
            }));
            
            setQuizQuestions(prev => [...prev, ...newQuestions]);
            toast({ title: 'Questions Generated!', description: `${newQuestions.length} questions have been generated from your lesson.` });

        } catch (error: any) {
            toast({ variant: 'destructive', title: 'Generation Failed', description: error.message });
        } finally {
            setIsGeneratingQuestions(false);
        }
    }

  const handleFileUpload = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;

    Papa.parse<any>(file, {
        header: true,
        skipEmptyLines: true,
        complete: (results) => {
            const requiredHeaders = ['questiontype', 'question', 'answer1', 'answer2', 'answer3', 'answer4', 'correct'];
            const optionalHeaders = ['imageurl'];
            const fileHeaders = results.meta.fields || [];

            if (!requiredHeaders.every(h => fileHeaders.includes(h))) {
                toast({
                    variant: 'destructive',
                    title: 'Invalid CSV Headers',
                    description: `CSV must contain the following headers: ${requiredHeaders.join(', ')}.`,
                    duration: 8000,
                });
                return;
            }

            const newQuestions: QuizQuestion[] = results.data.map((row: any) => {
                const questionType = (row.questiontype || 'single').toLowerCase();
                const answers = [row.answer1, row.answer2, row.answer3, row.answer4].filter(Boolean);
                const correctAnswersText = (row.correct || '').split(',').map((s: string) => s.trim());
                
                let correctAnswerIndexes: number[] = [];
                if (questionType === 'true-false') {
                    const correctBool = correctAnswersText[0].toLowerCase() === 'true';
                    correctAnswerIndexes = [answers.findIndex(a => a.toLowerCase() === String(correctBool))];
                } else {
                    correctAnswerIndexes = correctAnswersText.map(correctText => 
                        answers.findIndex(ans => ans.trim().toLowerCase() === correctText.toLowerCase())
                    ).filter(index => index !== -1);
                }

                if (correctAnswerIndexes.length === 0) {
                     toast({ variant: 'warning', title: 'Skipped Row', description: `Correct answer(s) for "${row.question}" not found in options.` });
                     return null;
                }

                return {
                    id: uuidv4(),
                    text: row.question || '',
                    answers: answers,
                    correctAnswer: correctAnswerIndexes.sort((a,b) => a-b),
                    questionType: questionType as 'single' | 'multiple' | 'true-false',
                    imageUrl: row.imageurl || '',
                };
            }).filter((q): q is QuizQuestion => q !== null);
            
            if (newQuestions.length > 0) {
                 setQuizQuestions(prev => [...prev, ...newQuestions]);
                 toast({ title: 'Upload Successful', description: `${newQuestions.length} questions have been added.` });
            } else {
                 toast({ variant: 'destructive', title: 'Upload Failed', description: 'No valid questions could be parsed.' });
            }
        },
        error: (error: any) => {
            toast({ variant: 'destructive', title: 'CSV Parsing Error', description: error.message });
        }
    });
};


  const validateInputs = () => {
    if (isHubOnlyMode) {
         if (!newHubName || !newHubMapUrl) {
            toast({ variant: 'destructive', title: 'Validation Error', description: 'New Hub Name and a Map Image are required.' });
            return false;
        }
    } else {
        if (!selectedHubId) {
            toast({ variant: 'destructive', title: 'Validation Error', description: 'You must select or create a Hub.' });
            return false;
        }
        if (selectedHubId === 'new' && (!newHubName || !newHubMapUrl)) {
            toast({ variant: 'destructive', title: 'Validation Error', description: 'New Hub Name and a Map Image are required.' });
            return false;
        }
        if (!chapterTitle || chapterNumber === '') {
            toast({ variant: 'destructive', title: 'Validation Error', description: 'Chapter Title and Number are required.' });
            return false;
        }
    }
    return true;
  }

  const handleSaveQuest = async () => {
    if (!validateInputs() || !mainTeacherUid || !activeGuild) return;
    setIsSaving(true);
    
    try {
        let finalHubId = selectedHubId;

        if (selectedHubId === 'new' || isHubOnlyMode) {
            const newHubRef = doc(collection(db, 'teachers', mainTeacherUid, 'questHubs'));
            await setDoc(newHubRef, {
                name: newHubName,
                worldMapUrl: newHubMapUrl,
                coordinates: hubCoordinates,
                hubOrder: newHubType === 'sidequest' ? 0 : newHubOrder,
                hubType: newHubType,
                guildId: activeGuild.id, // Assign active guild ID
                createdAt: serverTimestamp(),
                isVisibleToAll: hubIsVisibleToAll,
                assignedCompanyIds: hubIsVisibleToAll ? [] : hubAssignedCompanyIds,
                areRewardsEnabled: hubAreRewardsEnabled,
                rewardXp: Number(hubRewardXp) || 0,
                rewardGold: Number(hubRewardGold) || 0,
                isActive: true,
            });
            finalHubId = newHubRef.id;
            toast({ title: 'Hub Created!', description: 'The new quest hub has been added to your world map.' });
            
            if (isHubOnlyMode) {
                router.push('/teacher/quests');
                return;
            }
        }

        const chapterData: Partial<Chapter> = {
            hubId: finalHubId,
            title: chapterTitle,
            chapterNumber: Number(chapterNumber),
            isActive: isChapterActive,
            storyContent,
            mainImageUrl,
            videoUrl,
            storyAdditionalContent,
            decorativeImageUrl1,
            decorativeImageUrl2,
            lessonParts,
            coordinates: chapterCoordinates,
            createdAt: serverTimestamp(),
        };
        
        const finalQuizQuestions = quizQuestions.map(q => ({
            ...q,
            correctAnswer: Array.isArray(q.correctAnswer) ? q.correctAnswer : [],
        }));

        if (finalQuizQuestions.length > 0) {
            chapterData.quiz = {
                questions: finalQuizQuestions,
                settings: {
                    requirePassing,
                    passingScore,
                    includeInDailyTraining,
                }
            };
        }

        await addDoc(collection(db, 'teachers', mainTeacherUid, 'chapters'), chapterData);
        
        toast({
            title: 'Quest Created!',
            description: 'The new chapter has been saved and is now live for students.',
        });
        
        router.push('/teacher/quests');

    } catch (error) {
        console.error("Error saving quest:", error);
        toast({ variant: 'destructive', title: 'Save Failed', description: 'There was an error saving your quest. Please try again.' });
    } finally {
        setIsSaving(false);
    }
  }
  
  const handleMainImageUploadSuccess = (url: string) => {
    setMainImageUrl(url);
    const imgHtml = `<p style="text-align: center;"><img src="${url}" alt="Story Image" style="width: 100%; height: auto; border-radius: 8px; display: inline-block;" /></p>`;
    setStoryContent(imgHtml + storyContent);
  };
  
    const handleDecorativeImage1UploadSuccess = (url: string) => {
        setDecorativeImageUrl1(url);
        const imgHtml = `<p style="text-align: center;"><img src="${url}" alt="Decorative Image" style="width: 100%; height: auto; border-radius: 8px; display: inline-block;" /></p>`;
        setStoryContent(storyContent + imgHtml);
    };

    const handleDecorativeImage2UploadSuccess = (url: string) => {
        setDecorativeImageUrl2(url);
        const imgHtml = `<p style="text-align: center;"><img src="${url}" alt="Decorative Image" style="width: 100%; height: auto; border-radius: 8px; display: inline-block;" /></p>`;
        setStoryAdditionalContent(storyAdditionalContent + imgHtml);
    };

  const handleHubCompanyCheckboxChange = (companyId: string, checked: boolean) => {
        setHubAssignedCompanyIds(prev => 
            checked ? [...prev, companyId] : prev.filter(id => id !== companyId)
        );
    };
    
    const currentLessonPart = lessonParts[currentLessonPartIndex];
    const hasQuizQuestions = (quizQuestions?.length || 0) > 0;
    
    const sortedHubs = useMemo(() => {
        if (!activeGuild) return [];
        const visibleHubs = hubs.filter(hub => {
            if (activeGuild.isPrimary) {
                return !hub.guildId || hub.guildId === 'primary';
            }
            return hub.guildId === activeGuild.id;
        });

        const standard = visibleHubs.filter(h => h.hubType !== 'sidequest').sort((a, b) => a.hubOrder - b.hubOrder);
        const sidequests = visibleHubs.filter(h => h.hubType === 'sidequest').sort((a,b) => a.name.localeCompare(b.name));
        return [...sidequests, ...standard];
    }, [hubs, activeGuild]);

    const companiesInGuild = useMemo(() => {
        if (!activeGuild) return [];
        if (activeGuild.isPrimary) {
            return companies.filter(c => !c.guildId || c.guildId === 'primary');
        }
        return companies.filter(c => c.guildId === activeGuild.id);
    }, [companies, activeGuild]);


  if (isLoading) {
    return (
         <div className="flex min-h-screen w-full flex-col bg-muted/40"><TeacherHeader /><main className="flex-1 p-4 md:p-6 lg:p-8"><Loader2 className="mx-auto h-12 w-12 animate-spin" /></main></div>
    )
  }

  return (
    <>
      <MapGallery isOpen={isGalleryOpen} onOpenChange={setIsGalleryOpen} onMapSelect={setNewHubMapUrl} />
       <div className="relative flex min-h-screen w-full flex-col">
        {worldMapUrl && (
            <div 
              className="absolute inset-0 -z-10"
              style={{
                  backgroundImage: `url('${worldMapUrl}')`,
                  backgroundSize: 'cover',
                  backgroundPosition: 'center',
                  opacity: 0.5,
                  backgroundAttachment: 'fixed',
              }}
            />
        )}
        <TeacherHeader />
        <main className="flex-1 p-4 md:p-6 lg:p-8">
          <div className="max-w-4xl mx-auto space-y-6">
            <Button variant="outline" onClick={() => router.push('/teacher/quests')} className="mb-4">
              <ArrowLeft className="mr-2 h-4 w-4" />
              Back to All Quests
            </Button>
            <Card className="shadow-lg bg-card/90">
              <CardHeader>
                <CardTitle className="text-3xl">{isHubOnlyMode ? 'Create New Quest Hub' : 'Create New Quest'}</CardTitle>
                <CardDescription>
                  {isHubOnlyMode 
                      ? 'Define a new region on your world map where chapters can be placed.'
                      : 'Design a new chapter for your students. Start by defining the Hub, then add the chapter content.'
                  }
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-8">
                
                <div className="space-y-4 p-6 border rounded-lg">
                  <h3 className="text-xl font-semibold">
                      {isHubOnlyMode ? 'New Hub Details' : 'Phase 1: Quest Hub'}
                  </h3>
                  <p className="text-muted-foreground mb-4">A Hub is a location on the world map that contains multiple chapters, like a city or region.</p>
                  
                  {isLoading || !mainTeacherUid ? (
                      <Skeleton className="h-10 w-full" />
                  ) : (
                      <div className="space-y-4">
                          {!isHubOnlyMode && (
                              <div>
                                  <Label htmlFor="hub-select">Select an Existing Hub or Create a New One</Label>
                                  <Select onValueChange={setSelectedHubId} value={selectedHubId} disabled={isSaving}>
                                      <SelectTrigger id="hub-select">
                                          <SelectValue placeholder="Choose a Hub..." />
                                      </SelectTrigger>
                                      <SelectContent>
                                          <SelectItem value="new">-- Create a New Hub --</SelectItem>
                                          {sortedHubs.map(hub => (
                                              <SelectItem key={hub.id} value={hub.id}>
                                                  {hub.name} {hub.hubType === 'sidequest' ? '(Side Quest)' : `(Order: ${hub.hubOrder})`}
                                              </SelectItem>
                                          ))}
                                      </SelectContent>
                                  </Select>
                              </div>
                          )}
                          {(selectedHubId === 'new' || isHubOnlyMode) && (
                              <div className="p-4 border bg-secondary/50 rounded-md space-y-4">
                                  <h4 className="font-semibold text-md">New Hub Details</h4>
                                  <div className="space-y-2">
                                    <Label>Hub Type</Label>
                                    <RadioGroup value={newHubType} onValueChange={(v) => setNewHubType(v as 'standard' | 'sidequest')}>
                                        <div className="flex items-center space-x-2">
                                            <RadioGroupItem value="standard" id="type-standard"/>
                                            <Label htmlFor="type-standard">Standard Hub (Unlocks Sequentially)</Label>
                                        </div>
                                         <div className="flex items-center space-x-2">
                                            <RadioGroupItem value="sidequest" id="type-sidequest"/>
                                            <Label htmlFor="type-sidequest">Side Quest Hub (Always Visible)</Label>
                                        </div>
                                    </RadioGroup>
                                  </div>
                                  <div className="space-y-2">
                                      <Label htmlFor="new-hub-name">New Hub Name</Label>
                                      <Input 
                                          id="new-hub-name"
                                          placeholder="e.g., The Whispering Woods"
                                          value={newHubName}
                                          onChange={e => setNewHubName(e.target.value)}
                                          disabled={isSaving}
                                      />
                                  </div>
                                  <div className="space-y-2">
                                      <Label htmlFor="new-hub-order">Hub Order</Label>
                                      <Input 
                                          id="new-hub-order"
                                          type="number"
                                          placeholder="e.g., 2"
                                          value={newHubType === 'sidequest' ? '' : newHubOrder}
                                          onChange={e => setNewHubOrder(Number(e.target.value))}
                                          disabled={isSaving || newHubType === 'sidequest'} 
                                          />
                                          {newHubType === 'sidequest' && <p className="text-xs text-muted-foreground">Order is not applicable for Side Quest hubs.</p>}
                                  </div>
                                  <ImageUploader label="Hub's Regional Map" onUploadSuccess={setNewHubMapUrl} teacherUid={mainTeacherUid} storagePath="hub-maps" onGalleryOpen={() => setIsGalleryOpen(true)} />
                                  <Label>Position New Hub on World Map</Label>
                                  <div 
                                      className="relative aspect-[2048/1536] rounded-lg overflow-hidden bg-muted/50 border cursor-grab"
                                      onMouseDown={(e) => handleMapDrag(e, 'hub')}
                                  >
                                      <Image
                                          src={worldMapUrl}
                                          alt="World Map for Placement"
                                          fill
                                          className="object-contain"
                                          priority
                                      />
                                      <div
                                          className="absolute -translate-x-1/2 -translate-y-1/2 cursor-grabbing"
                                          style={{
                                              left: `${hubCoordinates.x}%`,
                                              top: `${hubCoordinates.y}%`,
                                          }}
                                      >
                                          <div className="w-5 h-5 bg-yellow-400 rounded-full ring-2 ring-white shadow-xl animate-pulse-glow"></div>
                                      </div>
                                  </div>
                                  
                                    <div className="pt-4 border-t space-y-4">
                                        <div className="flex items-center space-x-2">
                                            <Switch 
                                                id="enable-rewards-hub" 
                                                checked={hubAreRewardsEnabled} 
                                                onCheckedChange={setHubAreRewardsEnabled} 
                                            />
                                            <Label htmlFor="enable-rewards-hub">Enable Chapter Completion Rewards for this Hub</Label>
                                        </div>

                                        {hubAreRewardsEnabled && (
                                            <div className="grid grid-cols-2 gap-4 animate-in fade-in-50">
                                                <div className="space-y-2">
                                                    <Label htmlFor="hub-reward-xp" className="flex items-center gap-1"><Star className="h-4 w-4 text-yellow-400" /> XP Reward</Label>
                                                    <Input id="hub-reward-xp" type="number" value={hubRewardXp} onChange={(e) => setHubRewardXp(e.target.value === '' ? '' : Number(e.target.value))} placeholder="e.g., 25" />
                                                </div>
                                                <div className="space-y-2">
                                                     <Label htmlFor="hub-reward-gold" className="flex items-center gap-1"><Coins className="h-4 w-4 text-amber-500" /> Gold Reward</Label>
                                                    <Input id="hub-reward-gold" type="number" value={hubRewardGold} onChange={(e) => setHubRewardGold(e.target.value === '' ? '' : Number(e.target.value))} placeholder="e.g., 10" />
                                                </div>
                                            </div>
                                        )}
                                    </div>

                                  <div className="space-y-2 pt-4 border-t">
                                    <h4 className="font-semibold">Hub Visibility</h4>
                                     <div className="flex items-center space-x-2">
                                        <Checkbox
                                            id="visible-to-all-hub"
                                            checked={hubIsVisibleToAll}
                                            onCheckedChange={(checked) => setHubIsVisibleToAll(!!checked)}
                                        />
                                        <Label htmlFor="visible-to-all-hub">Visible to All Students</Label>
                                    </div>
                                    {!hubIsVisibleToAll && (
                                        <div className="space-y-2 pl-2">
                                            <Label>Assign to specific companies:</Label>
                                            <div className="grid grid-cols-2 gap-x-4 gap-y-2">
                                                {companiesInGuild.map(company => (
                                                    <div key={company.id} className="flex items-center space-x-2">
                                                        <Checkbox
                                                            id={`company-hub-${company.id}`}
                                                            checked={hubAssignedCompanyIds.includes(company.id)}
                                                            onCheckedChange={(checked) => handleHubCompanyCheckboxChange(company.id, !!checked)}
                                                        />
                                                        <Label htmlFor={`company-hub-${company.id}`}>{company.name}</Label>
                                                    </div>
                                                ))}
                                            </div>
                                        </div>
                                    )}
                                  </div>
                              </div>
                          )}
                      </div>
                  )}
                </div>
                
                {!isHubOnlyMode && (
                  <div className="space-y-6 p-6 border rounded-lg">
                      <div className="flex justify-between items-center">
                          <h3 className="text-xl font-semibold">Phase 2: Chapter Content</h3>
                          <AlertDialog>
                            <AlertDialogTrigger asChild>
                                <Button variant="outline" disabled={isGeneratingStory}>
                                    {isGeneratingStory ? <Loader2 className="mr-2 h-4 w-4 animate-spin"/> : <Sparkles className="mr-2 h-4 w-4" />}
                                    Generate Story
                                </Button>
                            </AlertDialogTrigger>
                            <AlertDialogContent>
                                <AlertDialogHeader>
                                    <AlertDialogTitle>Are you sure?</AlertDialogTitle>
                                    <AlertDialogDescription>
                                        This will replace any existing content in the Chapter Title and Story Content fields with a new, AI-generated story. This action cannot be undone.
                                    </AlertDialogDescription>
                                </AlertDialogHeader>
                                <AlertDialogFooter>
                                    <AlertDialogCancel>Cancel</AlertDialogCancel>
                                    <AlertDialogAction onClick={handleGenerateStory}>
                                        {isGeneratingStory ? <Loader2 className="mr-2 h-4 w-4 animate-spin"/> : "Yes, Generate Story"}
                                    </AlertDialogAction>
                                </AlertDialogFooter>
                            </AlertDialogContent>
                        </AlertDialog>
                      </div>
                      <Tabs defaultValue="story" className="w-full">
                      <TabsList className="grid w-full grid-cols-3">
                          <TabsTrigger value="story">Story</TabsTrigger>
                          <TabsTrigger value="lesson">Lesson</TabsTrigger>
                          <TabsTrigger value="quiz">Quiz</TabsTrigger>
                      </TabsList>
                      <TabsContent value="story" className="mt-6 space-y-4">
                          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                              <div className="space-y-2">
                                  <Label htmlFor="chapter-title">Chapter Title</Label>
                                  <Input id="chapter-title" placeholder="e.g., A Summons from the Throne" value={chapterTitle} onChange={e => setChapterTitle(e.target.value)} disabled={isSaving} />
                              </div>
                              <div className="space-y-2">
                                  <Label htmlFor="chapter-number">Chapter Number</Label>
                                  <Input id="chapter-number" type="number" placeholder="e.g., 1" value={chapterNumber} onChange={e => setChapterNumber(e.target.value === '' ? '' : Number(e.target.value))} disabled={isSaving || selectedHub?.hubType === 'sidequest'} />
                              </div>
                          </div>
                           <div className="flex items-center space-x-2">
                            <Switch id="chapter-active" checked={isChapterActive} onCheckedChange={setIsChapterActive} />
                            <Label htmlFor="chapter-active">{isChapterActive ? "Chapter is Active" : "Chapter is Deactivated"}</Label>
                           </div>
                          <ImageUploader label="Main Story Image" onUploadSuccess={handleMainImageUploadSuccess} teacherUid={mainTeacherUid} storagePath="quest-images" />
                          <div className="space-y-2">
                              <Label htmlFor="story-content">Story Content</Label>
                              <RichTextEditor ref={storyContentEditorRef} value={storyContent} onChange={setStoryContent} />
                          </div>
                          <ImageUploader label="Decorative Image 1" onUploadSuccess={handleDecorativeImage1UploadSuccess} teacherUid={mainTeacherUid} storagePath="quest-images" />
                          <div className="space-y-2">
                              <Label htmlFor="story-additional-content">Additional Story Content</Label>
                               <RichTextEditor ref={storyAdditionalContentEditorRef} value={storyAdditionalContent} onChange={setStoryAdditionalContent} />
                          </div>
                          <ImageUploader label="Decorative Image 2" onUploadSuccess={handleDecorativeImage2UploadSuccess} teacherUid={mainTeacherUid} storagePath="quest-images" />
                          <div className="space-y-2">
                              <Label htmlFor="video-url">YouTube Video URL</Label>
                              <Input id="video-url" placeholder="https://youtube.com/watch?v=..." value={videoUrl} onChange={e => setVideoUrl(e.target.value)} disabled={isSaving} />
                          </div>
                          {hubMapUrl && (
                              <div className="pt-4 space-y-2">
                                  <Label>Position Chapter on Hub Map</Label>
                                  <div 
                                      className="relative aspect-[2048/1152] rounded-lg overflow-hidden bg-muted/50 border cursor-grab"
                                      onMouseDown={(e) => handleMapDrag(e, 'chapter')}
                                  >
                                      <Image
                                          src={hubMapUrl}
                                          alt="Hub Map for Placement"
                                          fill
                                          className="object-contain"
                                          priority
                                      />
                                      <svg className="absolute top-0 left-0 w-full h-full" style={{ pointerEvents: 'none' }}>
                                          {chaptersInHub.slice(0, -1).map((chapter, index) => {
                                              const nextChapter = chaptersInHub[index + 1];
                                              return (
                                                  <line key={`line-${chapter.id}`} x1={`${chapter.coordinates.x}%`} y1={`${chapter.coordinates.y}%`} x2={`${nextChapter.coordinates.x}%`} y2={`${nextChapter.coordinates.y}%`} stroke="#10B981" strokeWidth="3" />
                                              )
                                          })}
                                           {chaptersInHub.length > 0 && (
                                                <line x1={`${chaptersInHub[chaptersInHub.length - 1].coordinates.x}%`} y1={`${chaptersInHub[chaptersInHub.length - 1].coordinates.y}%`} x2={`${chapterCoordinates.x}%`} y2={`${chapterCoordinates.y}%`} stroke="#10B981" strokeWidth="3" />
                                           )}
                                      </svg>
                                      {chaptersInHub.map(chapter => (
                                          <div key={chapter.id} className="absolute -translate-x-1/2 -translate-y-1/2" style={{ left: `${chapter.coordinates.x}%`, top: `${chapter.coordinates.y}%`}}>
                                            <div className="w-5 h-5 bg-green-500 rounded-full ring-2 ring-white shadow-xl"></div>
                                          </div>
                                      ))}
                                      <div
                                          className="absolute -translate-x-1/2 -translate-y-1/2 cursor-grabbing"
                                          style={{
                                              left: `${chapterCoordinates.x}%`,
                                              top: `${chapterCoordinates.y}%`,
                                          }}
                                      >
                                          <div className="w-5 h-5 bg-yellow-400 rounded-full ring-2 ring-white shadow-xl animate-pulse-glow"></div>
                                      </div>
                                  </div>
                              </div>
                          )}
                      </TabsContent>
                      <TabsContent value="lesson" className="mt-6 space-y-4">
                        <div className="flex justify-between items-center">
                            <h3 className="text-xl font-semibold">Lesson Parts</h3>
                            <div className="flex gap-2">
                                <Button variant="outline" size="sm" onClick={handleAddLessonPart}>
                                    <PlusCircle className="mr-2 h-4 w-4" /> Add Part
                                </Button>
                                {lessonParts.length > 1 && (
                                    <Button variant="destructive" size="sm" onClick={() => handleDeleteLessonPart(currentLessonPartIndex)}>
                                        <Trash2 className="mr-2 h-4 w-4" /> Delete Current Part
                                    </Button>
                                )}
                            </div>
                        </div>
                        {currentLessonPart ? (
                               <div className="p-4 border rounded-md bg-background/50 space-y-4">
                                  <RichTextEditor
                                      value={currentLessonPart.content}
                                      onChange={(content) => handleLessonPartChange(currentLessonPartIndex, content)}
                                  />
                                  <div className="flex justify-between items-center mt-4">
                                      <Button onClick={() => setCurrentLessonPartIndex(p => p - 1)} disabled={currentLessonPartIndex === 0}>
                                          <ArrowLeft className="mr-2 h-4 w-4" /> Previous
                                      </Button>
                                      <span className="text-sm font-semibold text-muted-foreground">
                                          Part {currentLessonPartIndex + 1} of {lessonParts.length}
                                      </span>
                                      <Button onClick={() => setCurrentLessonPartIndex(p => p + 1)} disabled={currentLessonPartIndex === lessonParts.length - 1}>
                                          Next <ArrowRight className="ml-2 h-4 w-4" />
                                      </Button>
                                  </div>
                              </div>
                          ) : (
                               <div className="text-center p-8 border-2 border-dashed rounded-lg">
                                  <p className="text-muted-foreground">This lesson has no content parts yet.</p>
                                  <Button onClick={handleAddLessonPart} className="mt-4">
                                      <PlusCircle className="mr-2 h-4 w-4" /> Add the First Part
                                  </Button>
                              </div>
                          )}
                      </TabsContent>
                      <TabsContent value="quiz" className="mt-6 space-y-6">
                            <div className="space-y-4 p-6 border rounded-lg bg-background/30">
                                <h3 className="text-xl font-semibold flex items-center gap-2"><Upload className="text-primary" /> Upload Questions via CSV</h3>
                                <div className="flex items-center gap-2">
                                    <Label htmlFor="csv-upload" className={cn(buttonVariants({ variant: 'default' }), "cursor-pointer")}>
                                        <Upload className="mr-2 h-4 w-4" />
                                        Upload CSV File
                                    </Label>
                                    <Input id="csv-upload" type="file" accept=".csv" onChange={handleFileUpload} className="hidden" />
                                    <a href="/bulk-add-quest-questions-template.csv" className={cn(buttonVariants({ variant: 'link' }))} download>
                                        Download Template
                                    </a>
                                </div>
                            </div>
                            <div className="space-y-4 p-6 border rounded-lg bg-background/30">
                                <h3 className="text-xl font-semibold flex items-center gap-2"><Sparkles className="text-primary" /> Generate Questions with the Oracle</h3>
                                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                    <div className="space-y-2">
                                        <Label htmlFor="ai-subject">Subject / Topic (for general questions)</Label>
                                        <Input id="ai-subject" placeholder="e.g. Photosynthesis" value={aiSubject} onChange={(e) => setAiSubject(e.target.value)} disabled={isGeneratingQuestions} />
                                    </div>
                                    <div className="space-y-2">
                                        <Label htmlFor="ai-grade">Grade Level</Label>
                                        <Select onValueChange={setAiGradeLevel} value={aiGradeLevel} disabled={isGeneratingQuestions}>
                                            <SelectTrigger id="ai-grade"><SelectValue placeholder="Choose a grade..." /></SelectTrigger>
                                            <SelectContent>{gradeLevels.map(g => <SelectItem key={g} value={g}>{g}</SelectItem>)}</SelectContent>
                                        </Select>
                                    </div>
                                </div>
                                <div className="space-y-2">
                                    <Label htmlFor="ai-num-questions">Number of Questions (1-10)</Label>
                                    <Input id="ai-num-questions" type="number" min="1" max="10" value={aiNumQuestions} onChange={(e) => setAiNumQuestions(e.target.value)} disabled={isGeneratingQuestions}/>
                                </div>
                                <div className="flex gap-2">
                                    <Button onClick={handleGenerateQuestions} disabled={isGeneratingQuestions || !aiSubject || !aiGradeLevel}>
                                        {isGeneratingQuestions ? <Loader2 className="mr-2 h-4 w-4 animate-spin"/> : <Sparkles className="mr-2 h-4 w-4" />}
                                        Generate by Subject
                                    </Button>
                                    <Button onClick={handleGenerateQuestionsFromText} variant="secondary" disabled={isGeneratingQuestions || !aiNumQuestions}>
                                        {isGeneratingQuestions ? <Loader2 className="mr-2 h-4 w-4 animate-spin"/> : <BookCopy className="mr-2 h-4 w-4" />}
                                        Generate From Lesson
                                    </Button>
                                </div>
                            </div>
                            <h3 className="text-xl font-semibold">Quiz Editor</h3>
                            <div className="p-4 border rounded-md space-y-4">
                               <div className="flex items-center space-x-2">
                                    <Switch 
                                        id="require-passing" 
                                        checked={requirePassing} 
                                        onCheckedChange={setRequirePassing}
                                        disabled={!hasQuizQuestions}
                                    />
                                    <Label htmlFor="require-passing" className={cn(!hasQuizQuestions && "text-muted-foreground")}>Require Minimum Score to Advance</Label>
                                </div>
                                {requirePassing && (
                                    <div className="space-y-2 animate-in fade-in-50">
                                        <Label htmlFor="passing-score" className={cn(!hasQuizQuestions && "text-muted-foreground")}>Passing Score (%)</Label>
                                        <Input 
                                            id="passing-score" 
                                            type="number" 
                                            min="0" 
                                            max="100" 
                                            value={passingScore} 
                                            onChange={(e) => setPassingScore(Number(e.target.value))} 
                                            disabled={!hasQuizQuestions}
                                        />
                                    </div>
                                )}
                                <div className="flex items-center space-x-2">
                                    <Switch 
                                        id="include-in-training" 
                                        checked={includeInDailyTraining}
                                        onCheckedChange={setIncludeInDailyTraining}
                                        disabled={!hasQuizQuestions}
                                    />
                                    <Label htmlFor="include-in-training" className={cn(!hasQuizQuestions && "text-muted-foreground")}>Include Quiz in Daily Training Pool</Label>
                                </div>
                            </div>
                            {quizQuestions.map((q, qIndex) => (
                                <Card key={q.id} className="p-4 bg-secondary/50">
                                    <div className="flex justify-between items-center mb-2">
                                        <Label className="font-semibold">Question {qIndex + 1}</Label>
                                        <Button variant="ghost" size="icon" onClick={() => handleRemoveQuizQuestion(q.id)}><Trash2 className="h-4 w-4 text-destructive" /></Button>
                                    </div>
                                    <div className="space-y-2">
                                        <Textarea placeholder="Question text" value={q.text} onChange={e => handleQuizQuestionChange(q.id, 'text', e.target.value)} />
                                        <div className="space-y-2">
                                            <Label htmlFor={`q-image-upload-${q.id}`} className="text-base">Image (Optional)</Label>
                                            <div className="flex items-center gap-2">
                                                 <Input 
                                                    id={`q-image-upload-${q.id}`}
                                                    type="file" 
                                                    accept="image/*"
                                                    className="hidden"
                                                    onChange={(e) => {
                                                        if(e.target.files && e.target.files[0]){
                                                            handleQuestionImageUpload(q.id, e.target.files[0])
                                                        }
                                                    }}
                                                    disabled={uploadingQuestionImage === q.id}
                                                />
                                                 <Label htmlFor={`q-image-upload-${q.id}`} className={cn(buttonVariants({ variant: 'outline' }), "cursor-pointer")}>
                                                    <Upload className="h-4 w-4" />
                                                </Label>
                                                 {uploadingQuestionImage === q.id && <Loader2 className="h-5 w-5 animate-spin" />}
                                                 {q.imageUrl && <Image src={q.imageUrl} alt="Question preview" width={50} height={50} className="rounded-md border"/>}
                                            </div>
                                        </div>
                                        <Select value={q.questionType} onValueChange={(value) => handleQuizQuestionChange(q.id, 'questionType', value)}>
                                            <SelectTrigger><SelectValue/></SelectTrigger>
                                            <SelectContent>
                                                <SelectItem value="single">Single Choice (Radio Buttons)</SelectItem>
                                                <SelectItem value="multiple">Multiple Choice (Checkboxes)</SelectItem>
                                                <SelectItem value="true-false">True/False</SelectItem>
                                            </SelectContent>
                                        </Select>
                                        
                                        <div className="space-y-2 pt-2">
                                            <Label>Answers (Select correct one(s))</Label>
                                            {q.answers.map((ans, aIndex) => (
                                                <div key={aIndex} className="flex items-center gap-2">
                                                    {q.questionType === 'single' || q.questionType === 'true-false' ? (
                                                        <RadioGroup value={String(q.correctAnswer[0])} onValueChange={value => handleCorrectQuizAnswerChange(q.id, Number(value))} className="flex items-center">
                                                            <RadioGroupItem value={String(aIndex)} id={`q${q.id}-a${aIndex}`} />
                                                        </RadioGroup>
                                                    ) : (
                                                        <Checkbox id={`q${q.id}-a${aIndex}`} checked={q.correctAnswer.includes(aIndex)} onCheckedChange={() => handleCorrectQuizAnswerChange(q.id, aIndex)} />
                                                    )}
                                                    <Input placeholder={`Answer ${aIndex + 1}`} value={ans} onChange={e => handleQuizAnswerChange(q.id, aIndex, e.target.value)} disabled={q.questionType === 'true-false'}/>
                                                    {q.questionType !== 'true-false' && (
                                                        <Button variant="ghost" size="icon" onClick={() => handleRemoveAnswerChoice(q.id, aIndex)} disabled={q.answers.length <= 2}>
                                                            <X className="h-4 w-4" />
                                                        </Button>
                                                    )}
                                                </div>
                                            ))}
                                        </div>
                                         {q.questionType !== 'true-false' && (
                                            <Button variant="outline" size="sm" onClick={() => handleAddAnswerChoice(q.id)}>
                                                <PlusCircle className="mr-2 h-4 w-4" /> Add Answer Choice
                                            </Button>
                                         )}
                                    </div>
                                </Card>
                            ))}
                            <Button variant="outline" onClick={handleAddQuizQuestion}>
                                <PlusCircle className="mr-2 h-4 w-4" /> Add Question
                            </Button>
                      </TabsContent>
                      </Tabs>
                  </div>
                )}

                <div className="flex justify-end pt-4 border-t">
                  <Button size="lg" onClick={handleSaveQuest} disabled={isSaving}>
                    {isSaving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />}
                      {isHubOnlyMode ? 'Save Hub' : 'Save Quest'}
                  </Button>
                </div>

              </CardContent>
            </Card>
          </div>
        </main>
      </div>
    </>
  );
}

export default function NewQuestPage() {
    return (
        <Suspense fallback={<div className="flex min-h-screen w-full flex-col bg-muted/40"><TeacherHeader /><main className="flex-1 p-4 md:p-6 lg:p-8"><Loader2 className="mx-auto h-12 w-12 animate-spin" /></main></div>}>
            <NewQuestForm />
        </Suspense>
    )
}
 