'use client';

import type { Student } from '@/lib/data';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Heart, Shield, Wand2, Skull, Swords } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Progress } from '@/components/ui/progress';
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip"
import { ScrollArea } from '../ui/scroll-area';

interface BattleDisplayProps {
    students: Student[];
    partyDamageBuff?: number;
}

const classStyles = {
    Guardian: 'border-amber-500 bg-amber-500/10',
    Healer: 'border-green-500 bg-green-500/10',
    Mage: 'border-blue-500 bg-blue-500/10',
    '': 'border-gray-500 bg-gray-500/10',
};

const classIcons = {
    Guardian: <Shield className="h-5 w-5 text-amber-500" />,
    Healer: <Heart className="h-5 w-5 text-green-500" />,
    Mage: <Wand2 className="h-5 w-5 text-blue-500" />,
    '': null
}

export function BattleDisplay({ students, partyDamageBuff }: BattleDisplayProps) {
    
    const sortedStudents = [...students].sort((a, b) => a.characterName.localeCompare(b.characterName));
    
    return (
        <TooltipProvider>
            <Card className="bg-card/60 backdrop-blur-sm flex flex-col max-h-[40vh]">
                <CardHeader>
                    <CardTitle>Battle Display</CardTitle>
                    <CardDescription>Your party's status.</CardDescription>
                </CardHeader>
                <CardContent className="flex-grow overflow-hidden">
                    <ScrollArea className="h-full pr-4">
                            <div className="space-y-3">
                                {sortedStudents.map(student => {
                                    const isFallen = student.hp <= 0;
                                    const hpPercentage = isFallen ? 0 : (student.hp / student.maxHp) * 100;
                                    const mpPercentage = isFallen ? 0 : (student.mp / student.maxMp) * 100;
                                    const isShielded = student.shielded && student.shielded.roundsRemaining > 0;
                                    const isGuarded = !!student.guardedBy;
                                    const guardian = isGuarded ? students.find(s => s.uid === student.guardedBy) : null;

                                    return (
                                        <Tooltip key={student.uid} delayDuration={100}>
                                            <TooltipTrigger asChild>
                                                <div className={cn(
                                                    "p-2 border-l-4 rounded-md", 
                                                    classStyles[student.class] || classStyles[''],
                                                    isFallen && "opacity-50"
                                                )}>
                                                    <div className="flex justify-between items-center text-sm font-bold">
                                                        <div className="flex items-center gap-1.5">
                                                            {isFallen ? <Skull className="h-5 w-5 text-gray-500" /> : classIcons[student.class]}
                                                            <span>{student.characterName}</span>
                                                            <div className={cn("flex items-center", !partyDamageBuff || partyDamageBuff <= 0 ? "hidden" : "")}>
                                                                <Tooltip>
                                                                    <TooltipTrigger>
                                                                        <div className='flex items-center gap-1'>
                                                                            <Swords className="h-4 w-4 text-yellow-400" />
                                                                            <span className="font-bold text-yellow-400">
                                                                                +{partyDamageBuff}
                                                                            </span>
                                                                        </div>
                                                                    </TooltipTrigger>
                                                                    <TooltipContent>
                                                                        <p>You have been empowered with a +{partyDamageBuff} base attack damage!</p>
                                                                    </TooltipContent>
                                                                </Tooltip>
                                                            </div>
                                                            {isShielded && (
                                                                <Tooltip>
                                                                    <TooltipTrigger asChild>
                                                                        <span className="cursor-help"><Shield className="h-4 w-4 text-sky-400" /></span>
                                                                    </TooltipTrigger>
                                                                    <TooltipContent>
                                                                        <p>Protected by {student.shielded?.casterName}'s Arcane Shield.</p>
                                                                    </TooltipContent>
                                                                </Tooltip>
                                                            )}
                                                            {isGuarded && (
                                                                <Tooltip>
                                                                    <TooltipTrigger asChild>
                                                                        <span className="cursor-help"><Shield className="h-4 w-4 text-amber-600" /></span>
                                                                    </TooltipTrigger>
                                                                    <TooltipContent>
                                                                        <p>Protected by {guardian?.characterName || 'a Guardian'}.</p>
                                                                    </TooltipContent>
                                                                </Tooltip>
                                                            )}
                                                        </div>
                                                        {isFallen && <span className="text-xs font-bold text-destructive">FALLEN</span>}
                                                    </div>
                                                    <div className="mt-1 space-y-1">
                                                        <div className="flex items-center gap-2 text-xs">
                                                            <span className="w-6 font-semibold text-red-500">HP:</span>
                                                            <Progress value={hpPercentage} className="h-2 flex-grow" />
                                                        </div>
                                                        <div className="flex items-center gap-2 text-xs">
                                                            <span className="w-6 font-semibold text-blue-500">MP:</span>
                                                            <Progress value={mpPercentage} className="h-2 flex-grow" />
                                                        </div>
                                                    </div>
                                                </div>
                                            </TooltipTrigger>
                                            <TooltipContent side="right">
                                                <p>HP: {student.hp} / {student.maxHp}</p>
                                                <p>MP: {student.mp} / {student.maxMp}</p>
                                            </TooltipContent>
                                        </Tooltip>
                                    )
                                })}
                            </div>
                    </ScrollArea>
                </CardContent>
            </Card>
        </TooltipProvider>
    );
}