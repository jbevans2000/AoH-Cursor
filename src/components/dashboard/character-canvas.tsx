
'use client';

import React, { useMemo } from 'react';
import Image from 'next/image';
import type { Student } from '@/lib/data';
import { type ArmorPiece, type Hairstyle, type ArmorSlot, type BaseBody } from '@/lib/forge';
import { cn } from '@/lib/utils';

const slotZIndex: Record<ArmorSlot, number> = {
    legs: 1,
    feet: 2,
    chest: 3,
    shoulders: 4,
    Hairstyle: 5,
    Helmet: 6,
    hands: 7,
    Pet: 20, 
};

interface CharacterCanvasProps {
    student: Student | null;
    allBodies: BaseBody[]; // Pass all bodies
    equipment: {
        bodyId: string | null;
        hairstyleId: string | null;
        hairstyleColorIndex: number | null;
        backgroundUrl: string | null;
        HelmetId: string | null;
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
    onMouseDown?: (e: React.MouseEvent<HTMLDivElement>, piece: ArmorPiece, layer: 'primary' | 'secondary') => void;
    activePieceId?: string | null;
    editingLayer?: 'primary' | 'secondary';
    isPreviewMode?: boolean;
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
    isPreviewMode,
    localPetTransforms,
}, ref) => {
    if (!student) return null;
    
    const baseBody = allBodies.find(b => b.id === equipment.bodyId) || null;

    const equippedArmorPieces = Object.entries(equipment)
        .filter(([key, value]) => key.endsWith('Id') && value && key !== 'bodyId' && key !== 'hairstyleId' && key !== 'petId')
        .map(([_, id]) => allArmor.find(a => a.id === id))
        .filter((p): p is ArmorPiece => !!p);
    
    const hairstyle = allArmor.find(a => a.id === equipment.hairstyleId && a.slot === 'Hairstyle');

    const hairstyleColorUrl = useMemo(() => {
        if (!hairstyle || !baseBody) return null;
        const colors = baseBody.gender === 'female' ? hairstyle.femaleColorImages : hairstyle.maleColorImages;
        if (!colors || colors.length === 0) return null;
        
        const selectedColorIndex = equipment.hairstyleColorIndex ?? 0;
        const selectedColor = colors[selectedColorIndex];
        
        return selectedColor?.imageUrl || null;
    }, [hairstyle, baseBody, equipment.hairstyleColorIndex]);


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
            {equipment.backgroundUrl && (
                <Image src={equipment.backgroundUrl} alt="Selected Background" fill className="object-cover z-0" />
            )}

            <div className="relative w-full h-full z-10">
                {selectedStaticAvatarUrl && !equipment.bodyId ? (
                    <Image src={selectedStaticAvatarUrl} alt="Selected Static Avatar" fill sizes="500px" className="object-contain"/>
                ) : (
                    <>
                        {baseBody && <Image src={baseBody.imageUrl} alt="Base Body" fill sizes="500px" className="object-contain" priority />}
            
                        {baseBody && hairstyleColorUrl && (
                            <div
                                className="absolute inset-0 flex items-center justify-center"
                                style={{ zIndex: slotZIndex.Hairstyle }}
                            >
                                <Image src={hairstyleColorUrl} alt="Hairstyle" fill sizes="500px" className="object-contain pointer-events-none" />
                            </div>
                        )}
                        
                        {baseBody && equippedArmorPieces.map(piece => {
                            if (piece.slot === 'Hairstyle') return null;
                            const zIndex = slotZIndex[piece.slot] || 1;
                            
                            let primaryImageUrl = piece.modularImageUrl;
                             if (['Helmet', 'chest', 'legs', 'hands', 'feet'].includes(piece.slot)) {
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

                {equippedPet && (
                    <div 
                        onMouseDown={onMouseDown ? (e) => onMouseDown(e, equippedPet, 'primary') : undefined}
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
                            zIndex: 20, 
                        }}
                    >
                         <Image src={equippedPet.modularImageUrl} alt={equippedPet.name} layout="fill" className="object-contain pointer-events-none"/>
                    </div>
                )}
            </div>
        </div>
    );
});
CharacterCanvas.displayName = 'CharacterCanvas';

export default CharacterCanvas;
