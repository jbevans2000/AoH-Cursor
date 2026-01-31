
'use client';

import { useState, useEffect, useMemo } from 'react';
import { useRouter } from 'next/navigation';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { collection, onSnapshot, query, orderBy, getDoc, doc } from 'firebase/firestore';
import { db, auth } from '@/lib/firebase';
import type { Student } from '@/lib/data';
import type { Boon } from '@/lib/boons';

import { TeacherHeader } from '@/components/teacher/teacher-header';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { useToast } from '@/hooks/use-toast';
import { ArrowLeft, Gift, PlusCircle, MinusCircle, Loader2, Search, User as UserIcon } from 'lucide-react';
import { adjustStudentInventory } from '@/ai/flows/manage-inventory';
import { ScrollArea } from '@/components/ui/scroll-area';
import { cn } from '@/lib/utils';
import Image from 'next/image';

const RewardRow = ({ reward, quantity, onInventoryChange, isUpdating }: {
    reward: Boon;
    quantity: number;
    onInventoryChange: (boonId: string, change: number) => void;
    isUpdating: boolean;
}) => {
    return (
        <div className="flex items-center justify-between p-3 border rounded-lg bg-background">
            <div className="flex items-center gap-4">
                <Image src={reward.imageUrl} alt={reward.name} width={40} height={40} className="rounded-md bg-secondary" />
                <div>
                    <p className="font-semibold">{reward.name}</p>
                    <p className="text-xs text-muted-foreground">{reward.description}</p>
                </div>
            </div>
            <div className="flex items-center justify-center gap-2">
                <Button
                    size="icon"
                    variant="outline"
                    className="h-8 w-8"
                    onClick={() => onInventoryChange(reward.id, -1)}
                    disabled={isUpdating || quantity === 0}
                >
                    <MinusCircle className="h-4 w-4" />
                </Button>
                {isUpdating ? (
                    <Loader2 className="h-6 w-6 animate-spin" />
                ) : (
                    <span className="font-bold text-xl w-8 text-center">{quantity}</span>
                )}
                <Button
                    size="icon"
                    variant="outline"
                    className="h-8 w-8"
                    onClick={() => handleInventoryChange(student.uid, reward.id, 1)}
                    disabled={isUpdating}
                >
                    <PlusCircle className="h-4 w-4" />
                </Button>
            </div>
        </div>
    );
};

export default function ManageRewardsPage() {
    const router = useRouter();
    const { toast } = useToast();

    const [teacher, setTeacher] = useState<User | null>(null);
    const [teacherUidToUse, setTeacherUidToUse] = useState<string | null>(null);
    const [students, setStudents] = useState<Student[]>([]);
    const [rewards, setRewards] = useState<Boon[]>([]);
    const [isLoading, setIsLoading] = useState(true);
    const [isUpdating, setIsUpdating] = useState<string | null>(null); // studentUid-boonId

    const [selectedStudent, setSelectedStudent] = useState<Student | null>(null);
    const [searchTerm, setSearchTerm] = useState('');

    useEffect(() => {
        const unsubscribe = onAuthStateChanged(auth, async (user) => {
            if (user) {
                setTeacher(user);
                const teacherDocRef = doc(db, 'teachers', user.uid);
                const teacherDocSnap = await getDoc(teacherDocRef);
                if (teacherDocSnap.exists() && teacherDocSnap.data().accountType === 'co-teacher') {
                    setTeacherUidToUse(teacherDocSnap.data().mainTeacherUid);
                } else {
                    setTeacherUidToUse(user.uid);
                }
            } else {
                router.push('/teacher/login');
            }
        });
        return () => unsubscribe();
    }, [router]);

    useEffect(() => {
        if (!teacherUidToUse) return;
        
        const studentsQuery = query(collection(db, 'teachers', teacherUidToUse, 'students'), orderBy('studentName'));
        const unsubStudents = onSnapshot(studentsQuery, (snapshot) => {
            setStudents(snapshot.docs.map(doc => ({ uid: doc.id, ...doc.data() } as Student)));
            setIsLoading(false);
        });

        const rewardsQuery = query(collection(db, 'teachers', teacherUidToUse, 'boons'), orderBy('name'));
        const unsubRewards = onSnapshot(rewardsQuery, (snapshot) => {
            setRewards(snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as Boon)));
        });

        return () => {
            unsubStudents();
            unsubRewards();
        };
    }, [teacherUidToUse]);

    const handleInventoryChange = async (studentUid: string, boonId: string, change: number) => {
        if (!teacherUidToUse) return;
        const updateKey = `${studentUid}-${boonId}`;
        setIsUpdating(updateKey);
        try {
            const result = await adjustStudentInventory({
                teacherUid: teacherUidToUse,
                studentUid,
                boonId,
                change
            });
            if (!result.success) {
                throw new Error(result.error || 'An unknown error occurred.');
            }
        } catch (error: any) {
            toast({
                variant: 'destructive',
                title: 'Update Failed',
                description: error.message
            });
        } finally {
            setIsUpdating(null);
        }
    };

    const filteredStudents = useMemo(() => {
        if (!searchTerm) return students;
        return students.filter(student =>
            student.studentName.toLowerCase().includes(searchTerm.toLowerCase()) ||
            student.characterName.toLowerCase().includes(searchTerm.toLowerCase())
        );
    }, [students, searchTerm]);

    if (isLoading) {
        return (
            <div className="flex min-h-screen w-full flex-col bg-muted/40">
                <TeacherHeader />
                <main className="flex-1 p-4 md:p-6 lg:p-8">
                    <div className="max-w-7xl mx-auto space-y-6">
                        <Skeleton className="h-10 w-48" />
                        <Skeleton className="h-96 w-full" />
                    </div>
                </main>
            </div>
        );
    }

    return (
        <div className="flex min-h-screen w-full flex-col bg-muted/40">
            <TeacherHeader />
            <main className="flex-1 p-4 md:p-6 lg:p-8">
                <div className="max-w-7xl mx-auto space-y-6">
                    <Button variant="outline" onClick={() => router.push('/teacher/dashboard')}>
                        <ArrowLeft className="mr-2 h-4 w-4" /> Back to Dashboard
                    </Button>

                    <Card>
                        <CardHeader>
                            <CardTitle className="flex items-center gap-2"><Gift /> Manage Student Rewards</CardTitle>
                            <CardDescription>Select a student to view and adjust their reward inventory.</CardDescription>
                        </CardHeader>
                        <CardContent className="grid grid-cols-1 md:grid-cols-3 gap-6">
                            <div className="md:col-span-1">
                                <Card>
                                    <CardHeader>
                                        <div className="relative">
                                            <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
                                            <Input 
                                                placeholder="Search students..." 
                                                className="pl-8"
                                                value={searchTerm}
                                                onChange={(e) => setSearchTerm(e.target.value)}
                                            />
                                        </div>
                                    </CardHeader>
                                    <CardContent>
                                        <ScrollArea className="h-96">
                                            <div className="space-y-2">
                                                {filteredStudents.map(student => (
                                                    <div 
                                                        key={student.uid}
                                                        onClick={() => setSelectedStudent(student)}
                                                        className={cn(
                                                            "p-2 rounded-md cursor-pointer hover:bg-accent flex items-center gap-2",
                                                            selectedStudent?.uid === student.uid && "bg-accent ring-2 ring-primary"
                                                        )}
                                                    >
                                                        <UserIcon className="h-4 w-4 text-muted-foreground" />
                                                        <span>{student.studentName}</span>
                                                    </div>
                                                ))}
                                            </div>
                                        </ScrollArea>
                                    </CardContent>
                                </Card>
                            </div>
                            <div className="md:col-span-2">
                                <Card className="h-full">
                                    <CardHeader>
                                        <CardTitle>
                                            {selectedStudent ? `Inventory for ${selectedStudent.characterName}` : 'Select a Student'}
                                        </CardTitle>
                                    </CardHeader>
                                    <CardContent>
                                        <ScrollArea className="h-[400px]">
                                            {selectedStudent ? (
                                                <div className="space-y-3">
                                                    {rewards.map(reward => (
                                                        <div key={reward.id} className="flex items-center justify-between p-3 border rounded-lg bg-background">
                                                            <div className="flex items-center gap-4">
                                                                <Image src={reward.imageUrl} alt={reward.name} width={40} height={40} className="rounded-md bg-secondary" />
                                                                <div>
                                                                    <p className="font-semibold">{reward.name}</p>
                                                                    <p className="text-xs text-muted-foreground">{reward.description}</p>
                                                                </div>
                                                            </div>
                                                            <div className="flex items-center justify-center gap-2">
                                                                <Button
                                                                    size="icon"
                                                                    variant="outline"
                                                                    className="h-8 w-8"
                                                                    onClick={() => handleInventoryChange(selectedStudent.uid, reward.id, -1)}
                                                                    disabled={isUpdating !== null || (selectedStudent.inventory?.[reward.id] || 0) === 0}
                                                                >
                                                                    <MinusCircle className="h-4 w-4" />
                                                                </Button>
                                                                {isUpdating === `${selectedStudent.uid}-${reward.id}` ? (
                                                                    <Loader2 className="h-6 w-6 animate-spin" />
                                                                ) : (
                                                                    <span className="font-bold text-xl w-8 text-center">{selectedStudent.inventory?.[reward.id] || 0}</span>
                                                                )}
                                                                <Button
                                                                    size="icon"
                                                                    variant="outline"
                                                                    className="h-8 w-8"
                                                                    onClick={() => handleInventoryChange(selectedStudent.uid, reward.id, 1)}
                                                                    disabled={isUpdating !== null}
                                                                >
                                                                    <PlusCircle className="h-4 w-4" />
                                                                </Button>
                                                            </div>
                                                        </div>
                                                    ))}
                                                </div>
                                            ) : (
                                                <div className="flex items-center justify-center h-full text-muted-foreground">
                                                    <p>Select a student from the list to see their rewards.</p>
                                                </div>
                                            )}
                                        </ScrollArea>
                                    </CardContent>
                                </Card>
                            </div>
                        </CardContent>
                    </Card>
                </div>
            </main>
        </div>
    );
}
