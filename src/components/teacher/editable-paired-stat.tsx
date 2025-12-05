
'use client';

import { useState, useEffect } from 'react';
import { Input } from '@/components/ui/input';
import { Loader2 } from 'lucide-react';
import { useToast } from '@/hooks/use-toast';
import type { Student } from '@/lib/data';
import { setStudentStat } from '@/ai/flows/manage-student-stats';
import { Button } from '../ui/button';

interface EditablePairedStatProps {
    student: Student;
    stat: 'hp' | 'mp';
    maxStat: 'maxHp' | 'maxMp';
    icon: React.ReactNode;
    label: string;
    teacherUid: string;
}

export function EditablePairedStat({ student, stat, maxStat, icon, label, teacherUid }: EditablePairedStatProps) {
    const [isEditing, setIsEditing] = useState(false);
    const [currentValue, setCurrentValue] = useState(student[stat] ?? 0);
    const [maxValue, setMaxValue] = useState(student[maxStat] ?? 0);
    const [isLoading, setIsLoading] = useState(false);
    const { toast } = useToast();

     useEffect(() => {
        setCurrentValue(student[stat] ?? 0);
        setMaxValue(student[maxStat] ?? 0);
    }, [student, stat, maxStat]);

    const handleSave = async () => {
        setIsLoading(true);
        const currentAmount = Number(currentValue);
        const maxAmount = Number(maxValue);

        if (isNaN(currentAmount) || isNaN(maxAmount) || currentAmount < 0 || maxAmount < 0) {
            toast({ variant: 'destructive', title: 'Invalid Input', description: 'Please enter non-negative numbers.' });
            setIsLoading(false);
            return;
        }

        const cappedCurrentAmount = Math.min(currentAmount, maxAmount);
        
        try {
            const currentResult = await setStudentStat({ teacherUid, studentUid: student.uid, stat, value: cappedCurrentAmount });
            const maxResult = await setStudentStat({ teacherUid, studentUid: student.uid, stat: maxStat, value: maxAmount });

            if (currentResult.success && maxResult.success) {
                 toast({ title: 'Stat Updated!', description: `${student.characterName}'s ${label} has been updated.` });
            } else {
                throw new Error(currentResult.error || maxResult.error || "An unknown error occurred.");
            }
        } catch (error: any) {
            toast({ variant: 'destructive', title: 'Update Failed', description: error.message });
        } finally {
            setIsEditing(false);
            setIsLoading(false);
        }
    };
    
    const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
        if (e.key === 'Enter') handleSave();
        else if (e.key === 'Escape') {
            setCurrentValue(student[stat] ?? 0);
            setMaxValue(student[maxStat] ?? 0);
            setIsEditing(false);
        }
    };


    if (isEditing) {
        return (
            <div className="space-y-2 cursor-default" onClick={(e) => e.stopPropagation()}>
                <div className="flex items-center gap-2">
                    <Input id={`${stat}-current`} type="number" value={currentValue} onChange={(e) => setCurrentValue(Number(e.target.value))} onKeyDown={handleKeyDown} className="h-8" />
                    <span>/</span>
                    <Input id={`${stat}-max`} type="number" value={maxValue} onChange={(e) => setMaxValue(Number(e.target.value))} onKeyDown={handleKeyDown} className="h-8" />
                </div>
                 <Button size="sm" onClick={handleSave} disabled={isLoading}>
                    {isLoading ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Save'}
                </Button>
            </div>
        )
    }

    return (
        <div 
            className="flex items-center space-x-2 cursor-pointer group"
            onClick={(e) => { e.stopPropagation(); setIsEditing(true);}}
        >
            {icon}
            <p className="font-semibold text-lg">{currentValue} / {maxValue}</p>
        </div>
    );
}
