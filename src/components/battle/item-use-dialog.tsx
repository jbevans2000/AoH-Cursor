
'use client';

import { useState, useEffect } from 'react';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { ScrollArea } from '@/components/ui/scroll-area';
import { useToast } from '@/hooks/use-toast';
import { Loader2, Book } from 'lucide-react';
import type { Student } from '@/lib/data';
import type { Boon } from '@/lib/boons';
import { collection, query, where, documentId, onSnapshot } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import { useBattleItem } from '@/ai/flows/use-battle-item';
import Image from 'next/image';

interface ItemUseDialogProps {
  isOpen: boolean;
  onOpenChange: (isOpen: boolean) => void;
  student: Student;
}

export function ItemUseDialog({ isOpen, onOpenChange, student }: ItemUseDialogProps) {
    const { toast } = useToast();
    const [consumables, setConsumables] = useState<Boon[]>([]);
    const [isLoadingItems, setIsLoadingItems] = useState(false);
    const [isUsing, setIsUsing] = useState<string | null>(null);

    useEffect(() => {
        if (isOpen && student.teacherUid && student.inventory) {
            const ownedConsumableIds = Object.keys(student.inventory).filter(id => student.inventory![id] > 0);
            if (ownedConsumableIds.length === 0) {
                 setConsumables([]);
                 return;
            }

            setIsLoadingItems(true);
            const itemsQuery = query(collection(db, 'teachers', student.teacherUid, 'boons'), where(documentId(), 'in', ownedConsumableIds));
            const unsubscribe = onSnapshot(itemsQuery, snapshot => {
                const fetchedItems = snapshot.docs
                    .map(doc => ({ id: doc.id, ...doc.data() } as Boon))
                    .filter(item => item.isConsumable && (item.effect.hpPercent || item.effect.mpPercent));
                setConsumables(fetchedItems);
                setIsLoadingItems(false);
            });
            return () => unsubscribe();
        }
    }, [isOpen, student.teacherUid, student.inventory]);
    
    const handleUseItem = async (boonId: string) => {
        if (!student.teacherUid || !student.uid) return;
        setIsUsing(boonId);
        try {
            const result = await useBattleItem({
                teacherUid: student.teacherUid,
                studentUid: student.uid,
                boonId: boonId,
            });
            if (result.success) {
                toast({ title: "Item Used!", description: result.message });
                onOpenChange(false);
            } else {
                throw new Error(result.error);
            }
        } catch (error: any) {
            toast({ variant: 'destructive', title: 'Could not use item', description: error.message });
        } finally {
            setIsUsing(null);
        }
    }

    return (
        <Dialog open={isOpen} onOpenChange={onOpenChange}>
            <DialogContent>
                <DialogHeader>
                    <DialogTitle>Use an Item</DialogTitle>
                    <DialogDescription>Select an item from your inventory to use in battle.</DialogDescription>
                </DialogHeader>
                <ScrollArea className="h-72 w-full rounded-md border p-4">
                    <div className="space-y-3">
                        {isLoadingItems && <Loader2 className="h-6 w-6 animate-spin mx-auto" />}
                        {!isLoadingItems && consumables.length === 0 && <p className="text-muted-foreground text-center">You have no usable battle items.</p>}
                        {consumables.map(item => (
                            <div key={item.id} className="flex items-center justify-between p-2 border rounded-md">
                                <div className="flex items-center gap-3">
                                    <Image src={item.imageUrl} alt={item.name} width={40} height={40} className="rounded-md" />
                                    <div>
                                        <p className="font-bold">{item.name}</p>
                                        <p className="text-xs text-muted-foreground">{item.description}</p>
                                    </div>
                                </div>
                                <div className="flex items-center gap-2">
                                     <span className="font-bold text-lg">{student.inventory?.[item.id] || 0}x</span>
                                     <Button size="sm" onClick={() => handleUseItem(item.id)} disabled={!!isUsing}>
                                        {isUsing === item.id ? <Loader2 className="h-4 w-4 animate-spin"/> : 'Use'}
                                     </Button>
                                </div>
                            </div>
                        ))}
                    </div>
                </ScrollArea>
                <DialogFooter>
                    <Button variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    )
}
