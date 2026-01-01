'use client';

import { useState, useMemo } from 'react';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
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
import { ScrollArea } from '@/components/ui/scroll-area';
import { Button } from '@/components/ui/button';
import type { Student } from '@/lib/data';
import type { ArmorPiece, ArmorSlot } from '@/lib/forge';
import { Card, CardHeader, CardContent, CardFooter } from '@/components/ui/card';
import Image from 'next/image';
import { useToast } from '@/hooks/use-toast';
import { Loader2, Coins, Star, ShieldCheck, ShoppingCart } from 'lucide-react';
import { purchaseArmor } from '@/ai/flows/manage-armor';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Tooltip, TooltipProvider, TooltipTrigger, TooltipContent } from '@/components/ui/tooltip';

interface ArmorCardProps {
  armor: ArmorPiece;
  student: Student;
  onPurchaseClick: (armor: ArmorPiece) => void;
  isPurchasing: boolean;
}

const ArmorCard = ({ armor, student, onPurchaseClick, isPurchasing }: ArmorCardProps) => {
  const isOwned = student.ownedArmorIds?.includes(armor.id);
  const meetsLevel = student.level >= armor.levelRequirement;
  const meetsClass = armor.classRequirement === 'Any' || armor.classRequirement === student.class;
  const canAfford = student.gold >= armor.goldCost;

  let buttonText = 'Purchase';
  let buttonDisabled = isPurchasing || isOwned || !meetsLevel || !meetsClass || !canAfford;
  if (isOwned) buttonText = 'Owned';
  else if (!meetsLevel) buttonText = `Requires Level ${armor.levelRequirement}`;
  else if (!meetsClass) buttonText = `Requires ${armor.classRequirement} Class`;
  else if (!canAfford) buttonText = 'Not Enough Gold';

  return (
    <TooltipProvider delayDuration={300}>
      <Tooltip>
        <TooltipTrigger asChild>
          <Card className="flex flex-col text-center">
            <CardHeader className="p-2">
              <div className="aspect-square relative w-full bg-secondary rounded-md overflow-hidden">
                <Image src={armor.imageUrl} alt={armor.name} fill className="object-contain" />
              </div>
            </CardHeader>
            <CardContent className="flex-grow space-y-1 p-2">
              <h4 className="font-bold">{armor.name}</h4>
              <div className="flex justify-center items-center gap-4 text-xs text-muted-foreground">
                {armor.slot !== 'Hairstyle' && armor.slot !== 'Pet' && (
                  <span className="flex items-center gap-1">
                    <ShieldCheck className="h-3 w-3" /> {armor.classRequirement}
                  </span>
                )}
                <span className="flex items-center gap-1">
                  <Star className="h-3 w-3" /> Lvl {armor.levelRequirement}
                </span>
              </div>
            </CardContent>
            <CardFooter className="flex-col gap-2 p-2">
              <div className="flex items-center gap-2 text-lg font-bold text-amber-600">
                <Coins className="h-5 w-5" />
                <span>{armor.goldCost.toLocaleString()}</span>
              </div>
              <Button className="w-full" onClick={() => onPurchaseClick(armor)} disabled={buttonDisabled}>
                <ShoppingCart className="mr-2 h-4 w-4" />
                {buttonText}
              </Button>
            </CardFooter>
          </Card>
        </TooltipTrigger>
        <TooltipContent side="bottom" className="max-w-xs bg-background border-border text-foreground">
          <p>{armor.description}</p>
        </TooltipContent>
      </Tooltip>
    </TooltipProvider>
  );
};

interface ArmoryDialogProps {
  isOpen: boolean;
  onOpenChange: (isOpen: boolean) => void;
  student: Student;
  allArmor: ArmorPiece[];
  itemType?: 'armor' | 'pet';
}

const armorSlotOrder: ArmorSlot[] = ['Hairstyle', 'Helmet', 'shoulders', 'chest', 'hands', 'legs', 'feet'];

export function ArmoryDialog({ isOpen, onOpenChange, student, allArmor, itemType = 'armor' }: ArmoryDialogProps) {
  const { toast } = useToast();
  const [isPurchasing, setIsPurchasing] = useState(false);
  const [confirmingPurchase, setConfirmingPurchase] = useState<ArmorPiece | null>(null);

  const handlePurchaseClick = (armor: ArmorPiece) => {
    setConfirmingPurchase(armor);
  };

  const handlePurchaseArmor = async (armorId: string) => {
    if (!student.teacherUid || !student.uid) return;

    setIsPurchasing(true);
    if (confirmingPurchase) setConfirmingPurchase(null);

    try {
      const result = await purchaseArmor({
        teacherUid: student.teacherUid,
        studentUid: student.uid,
        armorId,
      });

      if (result.success) {
        toast({ title: 'Purchase Successful!', description: result.message });
      } else {
        throw new Error(result.error);
      }
    } catch (error: any) {
      toast({ variant: 'destructive', title: 'Purchase Failed', description: error.message });
    } finally {
      setIsPurchasing(false);
    }
  };
  
  const filteredArmor = useMemo(() => {
    return allArmor.filter(armor => 
      (itemType === 'pet' ? armor.slot === 'Pet' : armor.slot !== 'Pet') &&
      (armor.classRequirement === 'Any' || armor.classRequirement === student.class)
    );
  }, [allArmor, itemType, student.class]);

  const armorBySlot = useMemo(() => {
    const slots: Record<string, ArmorPiece[]> = {};
    armorSlotOrder.forEach(slot => slots[slot] = []);
    
    filteredArmor.forEach(piece => {
        if(slots[piece.slot]) {
            slots[piece.slot].push(piece);
        }
    });

    for (const slot in slots) {
      slots[slot].sort((a,b) => a.levelRequirement - b.levelRequirement);
    }

    return slots;
  }, [filteredArmor]);

  return (
    <>
      <AlertDialog open={!!confirmingPurchase} onOpenChange={() => setConfirmingPurchase(null)}>
        <AlertDialogContent className="sm:max-w-xl">
          <AlertDialogHeader>
            <AlertDialogTitle className="text-2xl text-center">Purchase {confirmingPurchase?.name}?</AlertDialogTitle>
            <AlertDialogDescription>
              <div className="flex flex-col items-center gap-4 py-4">
                <div className="w-64 h-64 relative">
                  <Image
                    src={confirmingPurchase?.imageUrl || ''}
                    alt={confirmingPurchase?.name || ''}
                    fill
                    className="object-contain"
                  />
                </div>
                <p className="text-foreground text-base text-center">{confirmingPurchase?.description}</p>
                <p className="text-base">
                  This will cost <span className="font-bold text-amber-600">{confirmingPurchase?.goldCost} Gold</span>. Would you
                  like to purchase {confirmingPurchase?.name}?
                </p>
              </div>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={isPurchasing}>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={() => handlePurchaseArmor(confirmingPurchase!.id)} disabled={isPurchasing}>
              {isPurchasing ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Confirm Purchase'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      <Dialog open={isOpen} onOpenChange={onOpenChange}>
        <DialogContent className="max-w-4xl h-[90vh] flex flex-col">
          <DialogHeader>
            <DialogTitle>The {itemType === 'pet' ? 'Stable' : 'Armory'}</DialogTitle>
            <DialogDescription>
              Browse and purchase new {itemType === 'pet' ? 'pets' : 'items'}. Owned items will be available in The Forge.
            </DialogDescription>
          </DialogHeader>
          
          {itemType === 'pet' ? (
              <ScrollArea className="h-full w-full rounded-md border p-4">
                  <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
                      {filteredArmor.map(armor => (
                          <ArmorCard 
                              key={armor.id} 
                              armor={armor} 
                              student={student} 
                              onPurchaseClick={handlePurchaseClick}
                              isPurchasing={isPurchasing}
                          />
                      ))}
                  </div>
              </ScrollArea>
          ) : (
            <Tabs defaultValue={armorSlotOrder[0]} className="w-full flex-grow flex flex-col min-h-0">
                <TabsList className="grid w-full grid-cols-7">
                  {armorSlotOrder.map(slot => (
                      <TabsTrigger key={slot} value={slot} disabled={armorBySlot[slot]?.length === 0}>
                          {slot.charAt(0).toUpperCase() + slot.slice(1)}
                      </TabsTrigger>
                  ))}
                </TabsList>
                <div className="flex-grow mt-4 overflow-hidden">
                  {armorSlotOrder.map(slot => (
                      <TabsContent key={slot} value={slot} className="h-full m-0">
                          <ScrollArea className="h-full w-full rounded-md border p-4">
                               <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
                                  {armorBySlot[slot].map(armor => (
                                      <ArmorCard 
                                          key={armor.id} 
                                          armor={armor} 
                                          student={student} 
                                          onPurchaseClick={handlePurchaseClick}
                                          isPurchasing={isPurchasing}
                                      />
                                  ))}
                              </div>
                          </ScrollArea>
                      </TabsContent>
                  ))}
                </div>
            </Tabs>
          )}

          <DialogFooter className="pt-4">
            <Button variant="outline" onClick={() => onOpenChange(false)}>
              Close
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
