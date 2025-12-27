
'use client';

import React, { useMemo } from 'react';
import Image from 'next/image';
import type { Student } from '@/lib/data';
import { type ArmorPiece, type Hairstyle, type ArmorSlot, type BaseBody } from '@/lib/forge';
import { cn } from '@/lib/utils';
import { Skeleton } from '@/components/ui/skeleton';
import dynamic from 'next/dynamic';

const CharacterCanvas = dynamic(() => import('@/components/dashboard/character-canvas'), {
    ssr: false,
    loading: () => <CharacterViewerFallback />,
});


const slotZIndex: Record<ArmorSlot, number> = {
    legs: 1,
    feet: 2,
    chest: 3,
    shoulders: 4,
    Hairstyle: 5,
    Helmet: 6,
    hands: 7,
    Pet: 12, // This value is for when editing, not for display order
};

interface CharacterCanvasProps {
    student: Student | null;
    allBodies: BaseBody[]; // Pass all bodies
    equipment: {
        bodyId: string | null;
        hairstyleId: string | null;
        hairstyleColor: string | null;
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
    if (!student) return <Skeleton className="w-full h-full" />;
    
    const baseBody = allBodies.find(b => b.id === equipment.bodyId) || null;

    const equippedArmorPieces = Object.entries(equipment)
        .filter(([key, value]) => key.endsWith('Id') && value && key !== 'bodyId' && key !== 'hairstyleId' && key !== 'petId')
        .map(([_, id]) => allArmor.find(a => a.id === id))
        .filter((p): p is ArmorPiece => !!p);
    
    // Separate hairstyle for special rendering
    const hairstyle = allArmor.find(a => a.id === equipment.hairstyleId && a.slot === 'Hairstyle');

    // Determine which color to show for the hairstyle
    const hairstyleColorUrl = useMemo(() => {
        if (!hairstyle) return null;
        const colorString = baseBody?.gender === 'female' ? hairstyle.modularImageUrlFemale : hairstyle.modularImageUrlMale;
        const colors = colorString?.split(',') || [];
        const selectedColorIndex = student.equippedHairstyleColorIndex ?? 0;
        return colors[selectedColorIndex] || colors[0] || null;
    }, [hairstyle, baseBody?.gender, student.equippedHairstyleColorIndex]);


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
            
                        {baseBody && hairstyleColorUrl && (
                            <div
                                className="absolute inset-0 flex items-center justify-center"
                                style={{ zIndex: slotZIndex.Hairstyle }}
                            >
                                <Image src={hairstyleColorUrl} alt="Hairstyle" fill sizes="500px" className="object-contain pointer-events-none" />
                            </div>
                        )}
                        
                        {baseBody && equippedArmorPieces.map(piece => {
                            if (piece.slot === 'Hairstyle') return null; // Rendered separately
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

                {/* Pet Overlay - Rendered on top of static OR custom avatar */}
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
                            zIndex: 20, // Ensure pet is always on top for display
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

function CharacterViewerFallback() {
    return (
        <div className="w-full h-full flex items-center justify-center bg-gray-200">
            <Skeleton className="w-full h-full" />
        </div>
    );
}

export default CharacterCanvas;