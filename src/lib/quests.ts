

export interface QuizQuestion {
    id: string;
    text: string;
    answers: string[];
    correctAnswer: number[]; // Use an array to support single or multiple correct answers
    questionType: 'single' | 'multiple' | 'true-false';
    imageUrl?: string;
}

export interface Quiz {
    questions: QuizQuestion[];
    settings: {
        requirePassing: boolean;
        passingScore: number; // Percentage
        includeInDailyTraining?: boolean; // New setting
    };
}

export type Company = {
    id: string;
    name: string;
    logoUrl?: string;
}

export interface QuestHub {
    id: string;
    name: string;
    hubOrder: number; // e.g. 1, 2, 3... defines the sequence of hubs
    worldMapUrl: string; // The map image for the hub itself (e.g., Capitol City map)
    coordinates: { x: number; y: number }; // Position on the main world map
    storySummary?: string; // AI-generated running summary of the plot for this hub.
    areRewardsEnabled?: boolean;
    rewardXp?: number;
    rewardGold?: number;
    isVisibleToAll?: boolean;
    assignedCompanyIds?: string[];
    isActive?: boolean; // New field to control hub visibility
    hubType?: 'standard' | 'sidequest'; // New field for hub type
    guildId?: string; // ID of the guild this hub belongs to
    libraryHubId?: string; // ID of the hub from the Royal Library
}

export interface LessonPart {
    id: string;
    content: string;
}

export interface Chapter {
    id:string;
    hubId: string;
    title: string;
    chapterNumber: number;
    isActive?: boolean; // New field to control chapter visibility
    // Story media
    storyContent: string;
    mainImageUrl: string;
    videoUrl: string;
    decorativeImageUrl1: string;
    decorativeImageUrl2: string;
    storyAdditionalContent: string;
    
    // DEPRECATED Lesson Media - will be migrated to lessonParts. Still read in map/[hubId]/[chapterId], teacher quests edit/new for backward compatibility.
    lessonContent?: string;
    lessonMainImageUrl?: string;
    lessonVideoUrl?: string;
    lessonDecorativeImageUrl1?: string;
    lessonDecorativeImageUrl2?: string;

    // NEW Lesson Structure
    lessonParts?: LessonPart[];

    coordinates: { x: number; y: number }; // Position on the hub map
    quiz?: Quiz;
}

export interface QuestCompletionRequest {
    id: string;
    teacherUid: string;
    studentUid: string;
    studentName: string;
    characterName: string;
    hubId: string;
    chapterId: string;
    chapterNumber: number;
    chapterTitle: string;
    requestedAt: any; // Firestore ServerTimestamp
    quizScore?: number;
    quizAnswers?: { question: string; studentAnswer: string; correctAnswer: string; isCorrect: boolean }[];
}


// --- ROYAL LIBRARY TYPES ---

export interface LibraryHub {
    id: string;
    originalHubId: string;
    originalTeacherId: string;
    originalTeacherName: string;
    originalTeacherAvatarUrl?: string;
    name: string;
    worldMapUrl: string;
    coordinates?: { x: number; y: number };
    subject: string;
    gradeLevels: string[];
    tags: string[];
    sagaType: 'standalone' | 'ongoing';
    sagaName?: string;
    description: string;
    importCount: number;
    createdAt: any; // Firestore ServerTimestamp
    hubOrder: number;
    hubType?: 'standard' | 'sidequest';
    storySummary?: string;
}

export interface PendingLibraryHubSubmission {
    id: string;
    originalHubId: string;
    originalTeacherId: string;
    originalTeacherName: string;
    originalTeacherAvatarUrl?: string;
    name: string;
    worldMapUrl: string;
    coordinates: { x: number; y: number };
    hubOrder: number;
    hubType: 'standard' | 'sidequest';
    storySummary?: string;
    subject: string;
    gradeLevels: string[];
    tags: string[];
    sagaType: 'standalone' | 'ongoing';
    sagaName?: string;
    description: string;
    status: 'pending';
    submittedAt: any; // Firestore ServerTimestamp
    chapters: Chapter[];
}

export interface LibraryChapter extends Omit<Chapter, 'quiz' | 'lessonParts'> {
    originalChapterId: string;
    originalTeacherId: string;
    libraryHubId: string;
    quiz?: Quiz; // Making quiz optional
    lessonParts?: LessonPart[]; // Making lessonParts optional
}
