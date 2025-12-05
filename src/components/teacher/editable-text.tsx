
'use client';

import { useState, useEffect, useRef } from 'react';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Edit, Loader2 } from 'lucide-react';
import { useToast } from '@/hooks/use-toast';
import type { Student } from '@/lib/data';
import { updateStudentDetails } from '@/ai/flows/manage-student';

interface EditableTextProps {
    student: Student;
    field: 'studentName' | 'characterName';
    icon: React.ReactNode;
    label: string;
    teacherUid: string;
}

export function EditableText({ student, field, icon, label, teacherUid }: EditableTextProps) {
    const [isEditing, setIsEditing] = useState(false);
    const [value, setValue] = useState(student[field]);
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
        setValue(student[field]);
    }, [student, field]);

    const handleSave = async () => {
        if (!value.trim()) {
            toast({ variant: 'destructive', title: 'Invalid Input', description: 'Name cannot be empty.' });
            setValue(student[field]); // Revert to original
            setIsEditing(false);
            return;
        }
        setIsLoading(true);

        const updates = {
            studentName: field === 'studentName' ? value : student.studentName,
            characterName: field === 'characterName' ? value : student.characterName,
        };

        try {
            const result = await updateStudentDetails({
                teacherUid,
                studentUid: student.uid,
                ...updates
            });
            if (!result.success) {
                 throw new Error(result.error || `Could not update ${label}`);
            }
             toast({ title: 'Stat Updated!', description: `${student.characterName}'s ${label} has been updated.` });
        } catch (error: any) {
             toast({ variant: 'destructive', title: 'Update Failed', description: error.message });
             setValue(student[field]);
        } finally {
            setIsEditing(false);
            setIsLoading(false);
        }
    };
    
    const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
        if (e.key === 'Enter') handleSave();
        else if (e.key === 'Escape') {
            setValue(student[field]);
            setIsEditing(false);
        }
    }

    if (isEditing) {
        return (
            <div className="space-y-1">
                <Label htmlFor={`edit-${field}`} className="text-xs">{label}</Label>
                <Input
                    ref={inputRef}
                    id={`edit-${field}`}
                    type="text"
                    value={value}
                    onChange={(e) => setValue(e.target.value)}
                    onBlur={handleSave}
                    onKeyDown={handleKeyDown}
                    className="h-8"
                    disabled={isLoading}
                />
            </div>
        )
    }

    return (
        <div 
            className="flex items-center gap-2 cursor-pointer group w-full"
            onClick={() => setIsEditing(true)}
        >
            {icon}
            <span className="font-bold text-lg truncate" title={value}>{value}</span>
            <Edit className="h-4 w-4 text-muted-foreground opacity-0 group-hover:opacity-100 transition-opacity" />
        </div>
    );
}
