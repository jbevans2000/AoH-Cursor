
'use client';

import { useState, useEffect, useRef } from 'react';
import { Input } from '@/components/ui/input';
import { Loader2 } from 'lucide-react';
import { useToast } from '@/hooks/use-toast';
import type { Student } from '@/lib/data';
import { setStudentStat } from '@/ai/flows/manage-student-stats';

interface EditableStatProps {
    student: Student;
    stat: 'xp' | 'gold';
    icon: React.ReactNode;
    label: string;
    teacherUid: string;
}

export function EditableStat({ student, stat, icon, label, teacherUid }: EditableStatProps) {
    const [isEditing, setIsEditing] = useState(false);
    const [value, setValue] = useState(student[stat] ?? 0);
    const [isLoading, setIsLoading] = useState(false);
    const inputRef = useRef<HTMLInputElement>(null);
    const { toast } = useToast();

    useEffect(() => {
        if (isEditing && inputRef.current) {
            inputRef.current.focus();
            inputRef.current.select();
        }
    }, [isEditing]);

    useEffect(() => {
        setValue(student[stat] ?? 0);
    }, [student, stat]);

    const handleSave = async () => {
        setIsLoading(true);
        const amount = Number(value);
        if (isNaN(amount) || amount < 0) {
            toast({ variant: 'destructive', title: 'Invalid Input', description: 'Please enter a non-negative number.' });
            setValue(student[stat] ?? 0);
            setIsEditing(false);
            setIsLoading(false);
            return;
        }

        try {
            const result = await setStudentStat({ teacherUid, studentUid: student.uid, stat, value: amount });
            if (result.success) {
                toast({ title: 'Stat Updated!', description: `${student.characterName}'s ${label} has been set to ${amount}.` });
            } else {
                throw new Error(result.error);
            }
        } catch (error: any) {
            console.error(`Error updating ${stat}:`, error);
            toast({ variant: 'destructive', title: 'Update Failed', description: error.message || `Could not update ${label}.` });
            setValue(student[stat] ?? 0); // Revert on failure
        } finally {
            setIsEditing(false);
            setIsLoading(false);
        }
    };
    
    const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
        if (e.key === 'Enter') handleSave();
        else if (e.key === 'Escape') {
            setValue(student[stat] ?? 0);
            setIsEditing(false);
        }
    }

    if (isEditing) {
        return (
            <div className="flex items-center gap-2">
                {isLoading ? <Loader2 className="h-5 w-5 animate-spin" /> : icon}
                <Input
                    ref={inputRef}
                    type="number"
                    value={value}
                    onChange={(e) => setValue(Number(e.target.value))}
                    onBlur={handleSave}
                    onKeyDown={handleKeyDown}
                    className="h-8 w-24"
                    disabled={isLoading}
                />
            </div>
        )
    }

    return (
        <div 
            className="flex items-center space-x-2 cursor-pointer group"
            onClick={() => setIsEditing(true)}
        >
            {icon}
            <p className="font-semibold text-lg">{value.toLocaleString()}</p>
        </div>
    );
}
