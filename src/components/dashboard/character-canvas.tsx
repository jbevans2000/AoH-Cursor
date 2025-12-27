
'use client';

import React from 'react';
import Image from 'next/image';
import type { Student } from '@/lib/data';
import { type ArmorPiece, type Hairstyle, type ArmorSlot, type BaseBody } from '@/lib/forge';
import { cn } from '@/lib/utils';
import { Skeleton } from '@/components/ui/skeleton';

const slotZIndex: Record<ArmorSlot, number> = {
    legs: 1,
    feet: 2,
    chest: 3,
    shoulders: 4,
    head: 5,
    hands: 5,
    Pet: 12, // Pets should be on top
};

interface CharacterCanvasProps {
    student: Student | null;
    allBodies: BaseBody[]; // Pass all bodies
    equipment: {
        bodyId: string | null;
        hairstyleId: string | null;
        hairstyleColor: string | null;
        backgroundUrl: string | null;
        headId: string | null;
        shouldersId: string | null;
        chestId: string | null;
        handsId: string | null;
        legsId: string | null;
        feetId: string | null;
        petId: string | null;
    };
    allHairstyles: Hairstyle[];
    allArmor: ArmorPiece[];
    equippedPet?: ArmorPiece | null;
    selectedStaticAvatarUrl?: string | null;
    onMouseDown?: (e: React.MouseEvent<HTMLDivElement>, piece: ArmorPiece | Hairstyle, layer: 'primary' | 'secondary') => void;
    activePieceId?: string | null;
    editingLayer?: 'primary' | 'secondary';
    isPreviewMode?: boolean;
    localHairstyleTransforms?: Student['equippedHairstyleTransforms'];
    localArmorTransforms?: Student['armorTransforms'];
    localArmorTransforms2?: Student['armorTransforms2'];
    localPetTransforms?: Student['petTransforms'];
}

const CharacterCanvas = React.forwardRef<HTMLDivElement, CharacterCanvasProps>(({ 
    student,
    allBodies,
    equipment,
    allHairstyles,
    allArmor,
    equippedPet,
    selectedStaticAvatarUrl,
    onMouseDown,
    activePieceId,
    editingLayer,
    isPreviewMode,
    localHairstyleTransforms,
    localArmorTransforms,
    localArmorTransforms2,
    localPetTransforms,
}, ref) => {
    if (!student) return <Skeleton className="w-full h-full" />;
    
    const baseBody = allBodies.find(b => b.id === equipment.bodyId) || null;

    const hairstyle = allHairstyles.find(h => h.id === equipment.hairstyleId);
    const hairstyleColor = equipment.hairstyleColor || hairstyle?.colors[0]?.imageUrl;
        
    const equippedArmorPieces = Object.values(equipment)
        .map(id => allArmor.find(a => a.id === id))
        .filter((p): p is ArmorPiece => !!p && p.slot !== 'Pet');

    // Determine the correct key for pet transforms. Use a special key for static avatars.
    const petTransformKey = baseBody ? baseBody.id : 'static';
    const petTransform = localPetTransforms?.[petTransformKey] 
        || equippedPet?.transforms?.[petTransformKey] 
        || { x: 50, y: 50, scale: 40, rotation: 0 };


    return (
        <div 
            ref={ref}
            className="relative w-full h-full shadow-inner overflow-hidden"
            id="character-canvas-container"
        >
            {/* Background */}
            {equipment.backgroundUrl && (
                <Image src={equipment.backgroundUrl} alt="Selected Background" fill className="object-cover z-0" />
            )}

            <div className="relative w-full h-full z-10">
                {/* Static Avatar OR Custom Character */}
                {selectedStaticAvatarUrl && !equipment.bodyId ? (
                    <Image src={selectedStaticAvatarUrl} alt="Selected Static Avatar" fill sizes="500px" className="object-contain"/>
                ) : (
                    <>
                        {/* Custom Character Components */}
                        {baseBody && <Image src={baseBody.imageUrl} alt="Base Body" fill sizes="500px" className="object-contain" priority />}
            
                        {baseBody && hairstyleColor && hairstyle && (
                            <div
                                className="absolute inset-0 flex items-center justify-center"
                                style={{ zIndex: 10 }}
                            >
                                <Image src={hairstyleColor} alt="Hairstyle" fill sizes="500px" className="object-contain pointer-events-none" />
                            </div>
                        )}
                        
                        {baseBody && equippedArmorPieces.map(piece => {
                            const zIndex = slotZIndex[piece.slot] || 1;
                            
                            let primaryImageUrl = piece.modularImageUrl;
                            if (piece.slot === 'chest' || piece.slot === 'legs' || piece.slot === 'hands' || piece.slot === 'feet') {
                                primaryImageUrl = baseBody?.gender === 'female' ? piece.modularImageUrlFemale || piece.modularImageUrlMale || '' : piece.modularImageUrlMale || piece.modularImageUrlFemale || '';
                            }

                            return (
                                <React.Fragment key={piece.id}>
                                    <div
                                        className="absolute inset-0 flex items-center justify-center"
                                        style={{ zIndex: zIndex }}
                                    >
                                        <Image src={primaryImageUrl} alt={piece.name} fill sizes="500px" className="object-contain pointer-events-none" />
                                    </div>
                                    {piece.modularImageUrl2 && (
                                        <div
                                            className="absolute inset-0 flex items-center justify-center"
                                            style={{ zIndex: zIndex }}
                                        >
                                            <Image src={piece.modularImageUrl2} alt={`${piece.name} (secondary)`} fill sizes="500px" className="object-contain pointer-events-none" />
                                        </div>
                                    )}
                                </React.Fragment>
                            );
                        })}
                    </>
                )}

                {/* Pet Overlay - Rendered on top of static OR custom avatar */}
                {equippedPet && onMouseDown && (
                    <div 
                        onMouseDown={(e) => onMouseDown(e, equippedPet, 'primary')}
                        className={cn(
                            "absolute",
                            isPreviewMode ? "cursor-default pointer-events-none" : "cursor-move pointer-events-auto",
                            activePieceId !== equippedPet.id && !isPreviewMode && "opacity-75"
                        )}
                        style={{
                            top: 0,
                            left: 0,
                            width: '100%',
                            height: '100%',
                            transform: `translateX(${petTransform.x}%) translateY(${petTransform.y}%) translate(-50%, -50%) scale(${petTransform.scale / 100}) rotate(${petTransform.rotation || 0}deg)`,
                            zIndex: isPreviewMode ? slotZIndex.Pet : (activePieceId === equippedPet.id ? 20 : slotZIndex.Pet),
                        }}
                    >
                         <Image src={equippedPet.modularImageUrl} alt={equippedPet.name} fill sizes="100px" className="object-contain pointer-events-none"/>
                    </div>
                )}
            </div>
        </div>
    );
});
CharacterCanvas.displayName = 'CharacterCanvas';

export default CharacterCanvas;
