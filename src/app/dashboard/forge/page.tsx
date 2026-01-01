
'use client';

import React, { useState, useEffect, useMemo, useCallback, Suspense, lazy } from 'react';
import { useRouter } from 'next/navigation';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { getStorage, ref, uploadBytes, getDownloadURL } from 'firebase/storage';
import { db, auth, app } from '@/lib/firebase';
import { collection, onSnapshot, query, where, doc, getDoc, updateDoc, getDocs, documentId, orderBy } from 'firebase/firestore';
import type { Student } from '@/lib/data';
import { type ArmorPiece, type Hairstyle, type BaseBody, type ArmorSlot, type HairstyleColor } from '@/lib/forge';
import { DashboardHeader } from '@/components/dashboard/header';
import { Button } from '@/components/ui/button';
import { ArrowLeft, Save, Loader2, Hammer, Layers, Eye, Camera, X, Shirt, ArrowRight, ChevronsRight, ChevronsLeft, ShirtIcon, UserCheck, ChevronDown, Wand2, Scaling, Orbit, Scissors, Edit, Trash2, Gem, Package, Star, ShieldCheck } from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle, CardDescription, CardFooter } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { ScrollArea } from '@/components/ui/scroll-area';
import Image from 'next/image';
import { cn } from '@/lib/utils';
import { useToast } from '@/hooks/use-toast';
import { ArmoryDialog } from '@/components/dashboard/armory-dialog';
import { Label } from '@/components/ui/label';
import { Slider } from '@/components/ui/slider';
import { Switch } from '@/components/ui/switch';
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
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { avatarData } from '@/lib/avatars';
import dynamic from 'next/dynamic';
import { saveCustomAvatar } from '@/ai/flows/manage-avatar';
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from '@/components/ui/accordion';

const CharacterCanvas = dynamic(() => import('@/components/dashboard/character-canvas'), {
    ssr: false,
    loading: () => <div className="w-full h-full bg-gray-200 animate-pulse" />,
});


const backgroundImages = [
    { 
        imageUrl: 'https://firebasestorage.googleapis.com/v0/b/academy-heroes-mziuf.firebasestorage.app/o/Modular%20Sets%2FModular%20Backgrounds%2FChatGPT%20Image%20Sep%205%2C%202025%2C%2005_35_11%20AM.png?alt=media&token=e85c1eab-8d7d-489b-9660-97dd4d618143', 
        thumbnailUrl: "https://firebasestorage.googleapis.com/v0/b/academy-heroes-mziuf.firebasestorage.app/o/Modular%20Sets%2FModular%20Backgrounds%2Ftn_ChatGPT%20Image%20Sep%205%2C%202025%2C%2005_35_11%20AM.png?alt=media&token=c84759a6-45f6-4d70-8591-a46d89fd9445" 
    },
    { 
        imageUrl: 'https://firebasestorage.googleapis.com/v0/b/academy-heroes-mziuf.firebasestorage.app/o/Modular%20Sets%2FModular%20Backgrounds%2FChatGPT%20Image%20Sep%205%2C%202025%2C%2005_36_06%20AM.png?alt=media&token=6fa93f4d-d38a-4aab-9fa4-db58a783f922', 
        thumbnailUrl: "https://firebasestorage.googleapis.com/v0/b/academy-heroes-mziuf.firebasestorage.app/o/Modular%20Sets%2FModular%20Backgrounds%2Ftn_ChatGPT%20Image%20Sep%205%2C%202025%2C%2005_36_06%20AM.png?alt=media&token=d4a6e787-36c7-47e3-8caa-f1637bf3a6df" 
    },
    { 
        imageUrl: 'https://firebasestorage.googleapis.com/v0/b/academy-heroes-mziuf.firebasestorage.app/o/Modular%20Sets%2FModular%20Backgrounds%2FChatGPT%20Image%20Sep%205%2C%202025%2C%2005_37_19%20AM.png?alt=media&token=c182700f-596e-45ae-a2b1-8fd1fb76ea4b', 
        thumbnailUrl: "https://firebasestorage.googleapis.com/v0/b/academy-heroes-mziuf.firebasestorage.app/o/Modular%20Sets%2FModular%20Backgrounds%2Ftn_ChatGPT%20Image%20Sep%205%2C%202025%2C%2005_37_19%20AM.png?alt=media&token=7d870cf6-eb75-47d2-9c9c-d9bee26fa93e" 
    },
    { 
        imageUrl: 'https://firebasestorage.googleapis.com/v0/b/academy-heroes-mziuf.firebasestorage.app/o/Avatar%20Backgrounds%2FChatGPT%20Image%20Sep%205%2C%202025%2C%2005_38_56%20AM.png?alt=media&token=7e424757-f1cb-42a2-8496-93339ff16de4', 
        thumbnailUrl: "https://firebasestorage.googleapis.com/v0/b/academy-heroes-mziuf.firebasestorage.app/o/Modular%20Sets%2FModular%20Backgrounds%2Ftn_ChatGPT%20Image%20Sep%205%2C%202025%2C%2005_38_56%20AM.png?alt=media&token=8b20421b-ce00-4840-a600-8a05f7633041" 
    },
    { 
        imageUrl: 'https://firebasestorage.googleapis.com/v0/b/academy-heroes-mziuf.firebasestorage.app/o/Modular%20Sets%2FModular%20Backgrounds%2FChatGPT%20Image%20Sep%205%2C%202025%2C%2005_41_06%20AM.png?alt=media&token=6dc40884-e3ae-408c-9d9a-81c0fe58a146', 
        thumbnailUrl: "https://firebasestorage.googleapis.com/v0/b/academy-heroes-mziuf.firebasestorage.app/o/Modular%20Sets%2FModular%20Backgrounds%2Ftn_ChatGPT%20Image%20Sep%205%2C%202025%2C%2005_41_06%20AM.png?alt=media&token=0feffa03-770c-4c12-8537-58b91e72380f" 
    },
    { 
        imageUrl: 'https://firebasestorage.googleapis.com/v0/b/academy-heroes-mziuf.firebasestorage.app/o/Modular%20Sets%2FModular%20Backgrounds%2FChatGPT%20Image%20Sep%205%2C%202025%2C%2005_44_32%20AM.png?alt=media&token=d0cbf0d6-d3c6-4cd9-914f-c586cf7a3ad2', 
        thumbnailUrl: "https://firebasestorage.googleapis.com/v0/b/academy-heroes-mziuf.firebasestorage.app/o/Modular%20Sets%2FModular%20Backgrounds%2Ftn_ChatGPT%20Image%20Sep%205%2C%202025%2C%2005_44_32%20AM.png?alt=media&token=5971c433-ba17-4dfa-b901-2484940463fb" 
    },
    { 
        imageUrl: 'https://firebasestorage.googleapis.com/v0/b/academy-heroes-mziuf.firebasestorage.app/o/Modular%20Sets%2FModular%20Backgrounds%2FChatGPT%20Image%20Sep%205%2C%202025%2C%2005_46_44%20AM.png?alt=media&token=bb41a39a-a149-4f26-9e38-0669a861f00e', 
        thumbnailUrl: "https://firebasestorage.googleapis.com/v0/b/academy-heroes-mziuf.firebasestorage.app/o/Modular%20Sets%2FModular%20Backgrounds%2Ftn_ChatGPT%20Image%20Sep%205%2C%202025%2C%2005_46_44%20AM.png?alt=media&token=97824d50-9adb-48e1-8cbd-4e7818770a31" 
    },
    { 
        imageUrl: 'https://firebasestorage.googleapis.com/v0/b/academy-heroes-mziuf.firebasestorage.app/o/Modular%20Sets%2FModular%20Backgrounds%2FChatGPT%20Image%20Sep%205%2C%202025%2C%2005_50_59%20AM.png?alt=media&token=f347764f-d604-401a-ab3e-6e06fa859fea', 
        thumbnailUrl: "https://firebasestorage.googleapis.com/v0/b/academy-heroes-mziuf.firebasestorage.app/o/Modular%20Sets%2FModular%20Backgrounds%2Ftn_ChatGPT%20Image%20Sep%205%2C%202025%2C%2005_50_59%20AM.png?alt=media&token=22f7def7-cd52-440e-90a5-93e8c1908692" 
    },
    { 
        imageUrl: 'https://firebasestorage.googleapis.com/v0/b/academy-heroes-mziuf.firebasestorage.app/o/Modular%20Sets%2FModular%20Backgrounds%2FChatGPT%20Image%20Sep%205%2C%202025%2C%2006_03_10%20AM.png?alt=media&token=988bea5a-567b-416d-b85f-0348a65e27f5', 
        thumbnailUrl: "https://firebasestorage.googleapis.com/v0/b/academy-heroes-mziuf.firebasestorage.app/o/Modular%20Sets%2FModular%20Backgrounds%2Ftn_ChatGPT%20Image%20Sep%205%2C%202025%2C%2006_03_10%20AM.png?alt=media&token=f66fb5de-0f44-41c3-af34-476fad6ea526" 
    },
    { 
        imageUrl: 'https://firebasestorage.googleapis.com/v0/b/academy-heroes-mziuf.firebasestorage.app/o/Avatar%20Backgrounds%2F2D%20Background%20(1).png?alt=media&token=21d57d2c-0682-4b21-9016-89bfa3c0b40f', 
        thumbnailUrl: "https://firebasestorage.googleapis.com/v0/b/academy-heroes-mziuf.firebasestorage.app/o/Avatar%20Backgrounds%2Ftn_2D%20Background%20(1).jpg?alt=media&token=69c6ad03-13ba-4e1e-b348-df15ed0048ef" 
    },
    { 
        imageUrl: 'https://firebasestorage.googleapis.com/v0/b/academy-heroes-mziuf.firebasestorage.app/o/Avatar%20Backgrounds%2F2D%20Background%20(4).png?alt=media&token=59040c44-e775-4250-82e9-144a6ac5c2fa', 
        thumbnailUrl: "https://firebasestorage.googleapis.com/v0/b/academy-heroes-mziuf.firebasestorage.app/o/Avatar%20Backgrounds%2Ftn_2D%20Background%20(8).jpg?alt=media&token=fe6a57f3-2380-496d-b8e2-59f002fe4d47" 
    },
    {
        imageUrl: 'https://firebasestorage.googleapis.com/v0/b/academy-heroes-mziuf.firebasestorage.app/o/Avatar%20Backgrounds%2F2D%20Background%20(5).png?alt=media&token=7f750e07-d8b3-4838-9bfd-8276490469a5',
        thumbnailUrl: 'https://firebasestorage.googleapis.com/v0/b/academy-heroes-mziuf.firebasestorage.app/o/Avatar%20Backgrounds%2Ftn_2D%20Background%20(9).jpg?alt=media&token=f32715b2-b353-49b4-b3fd-1059c0397bf2'
    }
];


export default function ForgePage() {
    const router = useRouter();
    const { toast } = useToast();

    // Data State
    const [user, setUser] = useState<User | null>(null);
    const [student, setStudent] = useState<Student | null>(null);
    const [teacherUid, setTeacherUid] = useState<string | null>(null);
    const [allArmor, setAllArmor] = useState<ArmorPiece[]>([]);
    const [allBodies, setAllBodies] = useState<BaseBody[]>([]);
    const [isLoading, setIsLoading] = useState(true);
    const [isSettingAvatar, setIsSettingAvatar] = useState(false);

    // Dialog State
    const [isArmoryOpen, setIsArmoryOpen] = useState(false);
    const [isStableOpen, setIsStableOpen] = useState(false);
    const [isAvatarSetDialogOpen, setIsAvatarSetDialogOpen] = useState(false);

    // Equipment State
    const [equipment, setEquipment] = useState({
        bodyId: null as string | null,
        hairstyleId: null as string | null,
        hairstyleColorIndex: 0 as number,
        backgroundUrl: null as string | null,
        HelmetId: null as string | null,
        shouldersId: null as string | null,
        chestId: null as string | null,
        handsId: null as string | null,
        legsId: null as string | null,
        feetId: null as string | null,
        petId: null as string | null,
    });
    
    const [selectedStaticAvatarUrl, setSelectedStaticAvatarUrl] = useState<string | null>(null);

    // Sizer state for Pet only
    const [activePiece, setActivePiece] = useState<ArmorPiece | Hairstyle | null>(null);
    const [localPetTransforms, setLocalPetTransforms] = useState<Student['petTransforms']>({});
    const [isDragging, setIsDragging] = useState(false);
    const [isPreviewMode, setIsPreviewMode] = useState(false);
    
    // Collapsible Controls State
    const [isControlsOpen, setIsControlsOpen] = useState(true);

    useEffect(() => {
        const unsubscribe = onAuthStateChanged(auth, async (currentUser) => {
            if (currentUser) {
                setUser(currentUser);
                const studentMetaRef = doc(db, 'students', currentUser.uid);
                const studentMetaSnap = await getDoc(studentMetaRef);
                if (studentMetaSnap.exists()) {
                    const foundTeacherUid = studentMetaSnap.data().teacherUid;
                    setTeacherUid(foundTeacherUid);
                } else {
                    router.push('/dashboard');
                }
            } else {
                router.push('/');
            }
        });
        return () => unsubscribe();
    }, [router]);
    
    const fetchAllArmor = useCallback(async () => {
        if (!teacherUid) return;
        try {
            const armorQuery = query(collection(db, 'armorPieces'), where('isPublished', '==', true));
            const armorSnap = await getDocs(armorQuery);
            const armorData = armorSnap.docs.map(doc => ({ id: doc.id, ...doc.data() } as ArmorPiece));
            setAllArmor(armorData);
        } catch (e) {
            console.error("Error fetching all armor:", e);
            toast({ variant: 'destructive', title: "Error", description: "Could not load armory items." });
        }
    }, [teacherUid, toast]);


    useEffect(() => {
        if (!user || !teacherUid) return;

        fetchAllArmor();

        let unsubs: (()=>void)[] = [];
        const unsubStudent = onSnapshot(doc(db, 'teachers', teacherUid, 'students', user.uid), (doc) => {
            if (doc.exists()) {
                const studentData = { uid: doc.id, ...doc.data() } as Student;
                setStudent(studentData);
                setLocalPetTransforms(studentData.petTransforms || {});

                setEquipment({
                    bodyId: studentData.equippedBodyId || null,
                    hairstyleId: studentData.equippedHairstyleId || null,
                    hairstyleColorIndex: studentData.equippedHairstyleColorIndex ?? 0,
                    backgroundUrl: studentData.backgroundUrl || null,
                    HelmetId: studentData.equippedHeadId || null,
                    shouldersId: studentData.equippedShouldersId || null,
                    chestId: studentData.equippedChestId || null,
                    handsId: studentData.equippedHandsId || null,
                    legsId: studentData.equippedLegsId,
                    feetId: studentData.equippedFeetId,
                    petId: studentData.equippedPetId || null,
                });
                
                if (studentData.avatarUrl && !studentData.useCustomAvatar) {
                    setSelectedStaticAvatarUrl(studentData.avatarUrl);
                } else {
                    setSelectedStaticAvatarUrl(null);
                }
            }
        });
        unsubs.push(unsubStudent);
        
        const fetchHairstylesAndBodies = async () => {
             try {
                const bodiesQuery = query(collection(db, 'baseBodies'), orderBy('order'));
                 unsubs.push(onSnapshot(bodiesQuery, (snapshot) => {
                    setAllBodies(snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as BaseBody)));
                }));

             } catch (e) {
                console.error("Error fetching assets:", e);
                toast({ variant: 'destructive', title: "Error", description: "Could not load hairstyles or bodies." });
             } finally {
                setIsLoading(false);
             }
        }
        
        fetchHairstylesAndBodies();

        return () => {
            unsubs.forEach(unsub => unsub());
        };
    // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [user, teacherUid, toast, fetchAllArmor]);

    const ownedArmor = useMemo(() => {
        if (student?.ownedArmorIds && allArmor.length > 0) {
            return allArmor
                .filter(armor => student.ownedArmorIds?.includes(armor.id) && armor.slot !== 'Pet' && armor.slot !== 'Hairstyle')
                .sort((a,b) => (a.levelRequirement || 0) - (b.levelRequirement || 0));
        }
        return [];
    }, [student?.ownedArmorIds, allArmor]);

    const ownedHairstyles = useMemo(() => {
        if (student?.ownedArmorIds && allArmor.length > 0) {
            return allArmor.filter(armor => student.ownedArmorIds?.includes(armor.id) && armor.slot === 'Hairstyle');
        }
        return [];
    }, [student?.ownedArmorIds, allArmor]);

    const ownedPets = useMemo(() => {
        if (student?.ownedArmorIds && allArmor.length > 0) {
            return allArmor.filter(armor => student.ownedArmorIds?.includes(armor.id) && armor.slot === 'Pet');
        }
        return [];
    }, [student?.ownedArmorIds, allArmor]);


    const handleBodySelect = (bodyId: string) => {
        if (!student) return;
        setEquipment(prev => ({ ...prev, bodyId }));
        setSelectedStaticAvatarUrl(null);
    };
    
    const handleEquipItem = (item: ArmorPiece) => {
        if (item.slot === 'Pet') {
            const newPetId = equipment.petId === item.id ? null : item.id;
            setEquipment(prev => ({ ...prev, petId: newPetId }));
            setActivePiece(newPetId === item.id ? item : null);
        } else if (item.slot === 'Hairstyle') {
             if (equipment.hairstyleId === item.id) {
                setEquipment(prev => ({...prev, hairstyleId: null, hairstyleColorIndex: 0}));
            } else {
                setEquipment(prev => ({...prev, hairstyleId: item.id, hairstyleColorIndex: 0}));
            }
             setActivePiece(null);
             if (equipment.bodyId) setSelectedStaticAvatarUrl(null);
        } else {
            const slotKey = `${item.slot}Id` as keyof typeof equipment;
            setEquipment(prev => ({
                ...prev,
                [slotKey]: prev[slotKey as keyof typeof equipment] === item.id ? null : item.id
            }));
            setActivePiece(null);
            if (equipment.bodyId) setSelectedStaticAvatarUrl(null);
        }
    };
    
    const equippedHairstyle = allArmor.find(h => h.id === equipment.hairstyleId && h.slot === 'Hairstyle');
    const equippedPet = allArmor.find(p => p.id === equipment.petId);

    const handlePetSliderChange = (type: 'x' | 'y' | 'scale' | 'rotation', value: number) => {
        if (!activePiece || activePiece.id !== equippedPet?.id) return;

        const bodyId = equipment.bodyId || 'static';

        const updatePetTransform = (prev: any) => {
            const baseTransform = prev[bodyId] || (activePiece as ArmorPiece).transforms?.[bodyId] || {x:50, y:50, scale: 40, rotation: 0 };
            const newTransform = { ...baseTransform, [type]: value };
            return { ...prev, [bodyId]: newTransform };
        };
        
        setLocalPetTransforms(updatePetTransform);
    };
    
    const handlePetMouseDown = (e: React.MouseEvent<HTMLDivElement>, piece: ArmorPiece) => {
        if (isPreviewMode) return;
        
        e.preventDefault();
        e.stopPropagation();

        setActivePiece(piece);
        setIsDragging(true);
    };


    const handleMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
        if (!isDragging || !e.currentTarget || !activePiece || isPreviewMode || activePiece.id !== equippedPet?.id) return;
        e.preventDefault();
        const canvasRect = e.currentTarget.getBoundingClientRect();
        const newX = ((e.clientX - canvasRect.left) / canvasRect.width) * 100;
        const newY = ((e.clientY - canvasRect.top) / canvasRect.height) * 100;
        
        handlePetSliderChange('x', newX);
        handlePetSliderChange('y', newY);
    };

    const handleMouseUp = () => setIsDragging(false);

    const handleUnequipAll = () => {
        setEquipment(prev => ({
            ...prev,
            bodyId: null,
            hairstyleId: null, hairstyleColorIndex: 0,
            backgroundUrl: null,
            HelmetId: null, shouldersId: null, chestId: null, handsId: null, legsId: null, feetId: null, petId: null
        }));
        setSelectedStaticAvatarUrl(null);
        setActivePiece(null);
        toast({ title: "Appearance Cleared", description: "All armor and hairstyle have been removed."});
    };

    const handleBodyCycle = (direction: 'next' | 'prev') => {
        if (allBodies.length === 0) return;
        const selectableBodies = allBodies;
        if (selectableBodies.length === 0) return;
        
        const currentIndex = equipment.bodyId ? selectableBodies.findIndex(b => b.id === equipment.bodyId) : -1;
        let nextIndex;

        if(currentIndex === -1) {
            nextIndex = 0;
        } else if (direction === 'next') {
            nextIndex = (currentIndex + 1) % selectableBodies.length;
        } else {
            nextIndex = (currentIndex - 1 + selectableBodies.length) % selectableBodies.length;
        }
        handleBodySelect(selectableBodies[nextIndex].id);
    };

    const handleSetAvatar = async () => {
        if (!teacherUid || !user || !student) return;
        setIsSettingAvatar(true);

        try {
            let updates: Partial<Student> = {};

            if (selectedStaticAvatarUrl) {
                updates = {
                    avatarUrl: selectedStaticAvatarUrl,
                    useCustomAvatar: false, // Explicitly set to false for static avatars
                    // Important: Clear custom-build related fields
                    equippedBodyId: null,
                    equippedHairstyleId: null,
                    equippedHairstyleColorIndex: 0,
                    equippedHeadId: null,
                    equippedShouldersId: null,
                    equippedChestId: null,
                    equippedHandsId: null,
                    equippedLegsId: null,
                    equippedFeetId: null,
                    // Keep pet and background
                    equippedPetId: equipment.petId,
                    backgroundUrl: equipment.backgroundUrl,
                    petTransforms: localPetTransforms,
                };
            } else if (equipment.bodyId) {
                updates = {
                    useCustomAvatar: true, // It's a custom 2D character
                    equippedBodyId: equipment.bodyId,
                    equippedHairstyleId: equipment.hairstyleId,
                    equippedHairstyleColorIndex: equipment.hairstyleColorIndex,
                    backgroundUrl: equipment.backgroundUrl,
                    equippedHeadId: equipment.HelmetId,
                    equippedShouldersId: equipment.shouldersId,
                    equippedChestId: equipment.chestId,
                    equippedHandsId: equipment.handsId,
                    equippedLegsId: equipment.legsId,
                    equippedFeetId: equipment.feetId,
                    equippedPetId: equipment.petId,
                    petTransforms: localPetTransforms,
                };
            } else {
                 updates = {
                    useCustomAvatar: false, // Not a 2D character
                    avatarUrl: student.avatarUrl, // Revert to previous static if needed
                    equippedPetId: equipment.petId,
                    backgroundUrl: equipment.backgroundUrl,
                    petTransforms: localPetTransforms,
                };
            }
            
            const studentRef = doc(db, 'teachers', teacherUid, 'students', user.uid);
            await updateDoc(studentRef, updates);
            
            setIsAvatarSetDialogOpen(true);

        } catch (error: any) {
            console.error("Error setting avatar:", error);
            toast({ variant: 'destructive', title: 'Failed to Set Avatar', description: error.message || 'Could not update your avatar.' });
        } finally {
            setIsSettingAvatar(false);
        }
    };
    
    const armorSlotOrder: ArmorSlot[] = ['Helmet', 'shoulders', 'chest', 'hands', 'legs', 'feet'];

    const armorBySlot = useMemo(() => {
        const slots: Record<string, ArmorPiece[]> = {};
        armorSlotOrder.forEach(slot => slots[slot] = []);
        
        ownedArmor.forEach(piece => {
            if(slots[piece.slot]) {
                slots[piece.slot].push(piece);
            }
        });
        return slots;
    }, [ownedArmor]);
    
    const activePetTransform = useMemo(() => {
        if (!activePiece || activePiece.id !== equippedPet?.id) return null;
        const bodyId = equipment.bodyId || 'static';
        return localPetTransforms?.[bodyId] || equippedPet?.transforms?.[bodyId] || { x: 50, y: 50, scale: 40, rotation: 0 };
    }, [activePiece, equippedPet, equipment.bodyId, localPetTransforms]);

    const handleStaticAvatarClick = (url: string) => {
        setSelectedStaticAvatarUrl(url);
        setEquipment(prev => ({
            ...prev,
            bodyId: null,
            hairstyleId: null, hairstyleColorIndex: 0,
            HelmetId: null, shouldersId: null, chestId: null, handsId: null, legsId: null, feetId: null,
        }));
    };

    const renderStaticAvatarGroups = () => {
        if (!student) return null;

        const { class: studentClass, level = 1 } = student;
        const classAvatars = avatarData[studentClass];
        if (!classAvatars) return <p>No avatars available for your class.</p>;

        const unlockedLevels = Object.keys(classAvatars)
            .map(Number)
            .filter(l => l <= level)
            .sort((a,b) => a-b);
        
        return unlockedLevels.map(lvl => (
             <Collapsible key={lvl} className="w-full border-b">
                <CollapsibleTrigger className="flex justify-between items-center w-full p-4 hover:bg-muted/50">
                    <h3 className="text-2xl font-bold font-headline">Level {lvl} Avatars</h3>
                    <ChevronDown className="h-6 w-6 transition-transform duration-200 group-data-[state=open]:rotate-180" />
                </CollapsibleTrigger>
                <CollapsibleContent>
                    <div className="grid grid-cols-4 sm:grid-cols-8 gap-4 p-4">
                        {classAvatars[lvl].map((url: string, index: number) => {
                            const isCurrentlySelected = selectedStaticAvatarUrl === url;
                            return (
                                <div 
                                    key={`${lvl}-${index}`} 
                                    className={cn(
                                        "relative border-4 rounded-lg cursor-pointer transition-all duration-300 hover:scale-105 aspect-[3/4]",
                                        isCurrentlySelected ? 'border-primary ring-4 ring-primary/50' : 'border-transparent hover:border-primary/50'
                                    )}
                                    onClick={() => handleStaticAvatarClick(url)}
                                >
                                    <Image src={url} alt={`Avatar level ${lvl} - ${index + 1}`} fill className="w-full h-full rounded-md object-cover" />
                                     {isCurrentlySelected && (
                                        <div className="absolute top-1 right-1 bg-primary text-primary-foreground rounded-full p-1">
                                            <UserCheck className="h-4 w-4" />
                                        </div>
                                    )}
                                </div>
                            )
                        })}
                    </div>
                </CollapsibleContent>
            </Collapsible>
        ));
    };

    
    if (isLoading || !student) {
        return <div className="flex items-center justify-center h-screen"><Loader2 className="h-16 w-16 animate-spin"/></div>
    }

    return (
        <TooltipProvider>
            <div className="flex min-h-screen w-full flex-col bg-muted/40">
                <AlertDialog open={isAvatarSetDialogOpen} onOpenChange={setIsAvatarSetDialogOpen}>
                    <AlertDialogContent>
                        <AlertDialogHeader>
                            <AlertDialogTitle>Avatar Set!</AlertDialogTitle>
                            <AlertDialogDescription>
                            Your new look is now your main avatar!
                            </AlertDialogDescription>
                        </AlertDialogHeader>
                        <AlertDialogFooter>
                            <AlertDialogAction onClick={() => { router.push('/dashboard') }}>
                                Return to Dashboard
                            </AlertDialogAction>
                        </AlertDialogFooter>
                    </AlertDialogContent>
                </AlertDialog>
                {student && <ArmoryDialog isOpen={isArmoryOpen} onOpenChange={setIsArmoryOpen} student={student} allArmor={allArmor} itemType='armor' />}
                {student && <ArmoryDialog isOpen={isStableOpen} onOpenChange={setIsStableOpen} student={student} allArmor={allArmor} itemType='pet' />}
                <DashboardHeader />
                <main className="flex-1 p-4 md:p-6 lg:p-8">
                    <div className="w-full max-w-7xl mx-auto space-y-4">
                        <div className="flex justify-between items-center">
                            <Button variant="outline" onClick={() => router.push('/dashboard')}><ArrowLeft className="mr-2 h-4 w-4"/> Back to Dashboard</Button>
                            <div className="flex gap-2">
                                <Button onClick={() => setIsArmoryOpen(true)}>
                                    <Hammer className="mr-2 h-4 w-4"/>
                                    The Armory
                                </Button>
                                <Button onClick={() => setIsStableOpen(true)}>
                                    <Gem className="mr-2 h-4 w-4"/>
                                    The Stable
                                </Button>
                                <Button variant="secondary" onClick={handleUnequipAll}><ShirtIcon className="mr-2 h-4 w-4" />Unequip All</Button>
                                <Button variant="default" onClick={handleSetAvatar} disabled={isSettingAvatar || (!selectedStaticAvatarUrl && !equipment.bodyId && !equipment.petId)}>
                                    {isSettingAvatar ? <Loader2 className="mr-2 h-4 w-4 animate-spin"/> : <Camera className="mr-2 h-4 w-4" />}
                                    Set as Custom Avatar
                                </Button>
                            </div>
                        </div>

                        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
                            <div className="lg:col-span-3 flex flex-col gap-6">
                                <Card className="h-auto flex flex-col">
                                    <CardHeader>
                                        <CardTitle>The Forge</CardTitle>
                                        <CardDescription>Select your equipment.</CardDescription>
                                    </CardHeader>
                                    <CardContent className="flex-grow overflow-hidden">
                                        <Tabs defaultValue="body" className="w-full h-full flex flex-col">
                                            <TabsList className="grid w-full grid-cols-3">
                                                <TabsTrigger value="body">Body</TabsTrigger>
                                                <TabsTrigger value="hair">Hair</TabsTrigger>
                                                <TabsTrigger value="armor">Armor</TabsTrigger>
                                            </TabsList>
                                            <div className="flex-grow mt-4">
                                                <TabsContent value="body" className="p-1">
                                                    {allBodies && allBodies.length > 0 ? (
                                                        <div className="grid grid-cols-3 gap-2">
                                                            {allBodies.map(item => (
                                                                <Card 
                                                                    key={item.id} 
                                                                    className={cn( "cursor-pointer hover:border-primary", equipment.bodyId === item.id && "border-2 border-primary" )}
                                                                    onClick={() => handleBodySelect(item.id)} >
                                                                    <CardContent className="p-1 aspect-square">
                                                                        <Image src={item.thumbnailUrl || item.imageUrl} alt={item.name} width={100} height={100} className="w-full h-full object-contain rounded-sm bg-secondary" />
                                                                    </CardContent>
                                                                </Card>
                                                            ))}
                                                        </div>
                                                    ) : <p className="text-muted-foreground text-sm col-span-3 text-center py-2">No base bodies found.</p>}
                                                </TabsContent>
                                                <TabsContent value="hair" className="p-1">
                                                    <ScrollArea className="h-[55vh] pr-2">
                                                        <div className="grid grid-cols-3 gap-2">
                                                            {ownedHairstyles.map(item => (
                                                                <Tooltip key={item.id}>
                                                                    <TooltipTrigger asChild>
                                                                        <Card 
                                                                            className={cn( "cursor-pointer hover:border-primary", equipment.hairstyleId === item.id && "border-2 border-primary" )}
                                                                            onClick={() => handleEquipItem(item)}
                                                                        >
                                                                            <CardContent className="p-1 aspect-square">
                                                                                <Image src={item.thumbnailUrl || item.imageUrl} alt={item.name} width={100} height={100} className="w-full h-full object-contain rounded-sm bg-secondary" />
                                                                            </CardContent>
                                                                        </Card>
                                                                    </TooltipTrigger>
                                                                    <TooltipContent>
                                                                        <p>{item.name}</p>
                                                                    </TooltipContent>
                                                                </Tooltip>
                                                            ))}
                                                        </div>
                                                        {equippedHairstyle && (
                                                            <div className="mt-4">
                                                                <Label className="font-semibold">Color</Label>
                                                                <div className="grid grid-cols-5 gap-2 mt-2">
                                                                    {(student.gender === 'female' ? equippedHairstyle.femaleColorImages : equippedHairstyle.maleColorImages)?.map((color, index) => {
                                                                        const thumbnailUrl = color.thumbnailUrl || color.imageUrl; // Fallback
                                                                        if (!thumbnailUrl) return null;
                                                                        return (
                                                                            <Tooltip key={index}>
                                                                                <TooltipTrigger asChild>
                                                                                    <div 
                                                                                        key={index} 
                                                                                        className={cn("h-12 w-12 rounded-md border-2 cursor-pointer", equipment.hairstyleColorIndex === index ? "border-primary ring-2 ring-primary" : "border-transparent")}
                                                                                        onClick={() => setEquipment(prev => ({...prev, hairstyleColorIndex: index}))} >
                                                                                        <div className="w-full h-full rounded-sm bg-secondary p-1"><Image src={thumbnailUrl} alt={`Color ${index+1}`} width={48} height={48} className="w-full h-full object-contain"/></div>
                                                                                    </div>
                                                                                </TooltipTrigger>
                                                                                <TooltipContent>
                                                                                    <p>{color.name || `Color ${index + 1}`}</p>
                                                                                </TooltipContent>
                                                                            </Tooltip>
                                                                        )
                                                                    })}
                                                                </div>
                                                            </div>
                                                        )}
                                                    </ScrollArea>
                                                </TabsContent>
                                                <TabsContent value="armor" className="p-1">
                                                    <ScrollArea className="h-[55vh] pr-2">
                                                        <Accordion type="multiple" defaultValue={armorSlotOrder} className="w-full">
                                                            {armorSlotOrder.map(slot => (
                                                                <AccordionItem value={slot} key={slot}>
                                                                    <AccordionTrigger className="capitalize text-lg font-semibold">
                                                                        {slot}
                                                                    </AccordionTrigger>
                                                                    <AccordionContent>
                                                                        <div className="grid grid-cols-3 gap-2">
                                                                            {armorBySlot[slot]?.length === 0 ? (
                                                                                <p className="text-muted-foreground text-sm col-span-3 text-center py-2">No items owned.</p>
                                                                            ) : (
                                                                                armorBySlot[slot].map(item => {
                                                                                    const slotKey = `${item.slot}Id` as keyof typeof equipment;
                                                                                    const isEquipped = equipment[slotKey as keyof typeof equipment] === item.id;
                                                                                    return (
                                                                                        <Tooltip key={item.id}>
                                                                                            <TooltipTrigger asChild>
                                                                                                <Card 
                                                                                                    className={cn("cursor-pointer hover:border-primary", isEquipped && "border-2 border-primary")}
                                                                                                    onClick={() => handleEquipItem(item)} >
                                                                                                    <CardContent className="p-1 aspect-square">
                                                                                                        <Image src={item.thumbnailUrl || item.imageUrl} alt={item.name} width={100} height={100} className="w-full h-full object-contain rounded-sm bg-secondary" />
                                                                                                    </CardContent>
                                                                                                </Card>
                                                                                            </TooltipTrigger>
                                                                                            <TooltipContent>
                                                                                                <p className="font-bold">{item.name}</p>
                                                                                                {item.setName && <p className="font-semibold text-primary">{item.setName}</p>}
                                                                                                <p><span className="flex items-center gap-1"><Star className="h-4 w-4" /> Lvl {item.levelRequirement}</span></p>
                                                                                                <p><span className="flex items-center gap-1"><ShieldCheck className="h-4 w-4" /> {item.classRequirement}</span></p>
                                                                                            </TooltipContent>
                                                                                        </Tooltip>
                                                                                    )
                                                                                })
                                                                            )}
                                                                        </div>
                                                                    </AccordionContent>
                                                                </AccordionItem>
                                                            ))}
                                                        </Accordion>
                                                    </ScrollArea>
                                                </TabsContent>
                                            </div>
                                        </Tabs>
                                    </CardContent>
                                </Card>
                                <div className="grid grid-cols-1 gap-6">
                                    <Card>
                                        <CardHeader><CardTitle>Backgrounds</CardTitle></CardHeader>
                                        <CardContent className="grid grid-cols-3 gap-2">
                                            {backgroundImages.map((bg, index) => (
                                                <div key={index} className={cn("border p-1 rounded-md cursor-pointer hover:border-primary", equipment.backgroundUrl === bg.imageUrl && "border-primary ring-2 ring-primary")} onClick={() => setEquipment(prev => ({...prev, backgroundUrl: bg.imageUrl}))}>
                                                    <Image src={bg.thumbnailUrl} alt="Background" width={150} height={100} className="w-full h-auto object-cover rounded-sm" />
                                                </div>
                                            ))}
                                        </CardContent>
                                    </Card>
                                    <Card>
                                        <CardHeader><CardTitle>My Pets</CardTitle></CardHeader>
                                        <CardContent className="grid grid-cols-3 gap-2">
                                            {ownedPets.length > 0 ? ownedPets.map(pet => (
                                                <div key={pet.id} className={cn("border p-1 rounded-md cursor-pointer hover:border-primary", equipment.petId === pet.id && "border-primary ring-2 ring-primary")} onClick={() => handleEquipItem(pet)}>
                                                    <Image src={pet.thumbnailUrl || pet.imageUrl} alt={pet.name} width={100} height={100} className="w-full h-auto object-contain rounded-sm bg-secondary" />
                                                </div>
                                            )) : <p className="text-muted-foreground text-sm col-span-3 text-center py-2">Visit The Stable to purchase pets.</p>}
                                        </CardContent>
                                    </Card>
                                </div>
                            </div>
                            
                            <div className="lg:col-span-9 relative" onMouseUp={handleMouseUp} onMouseLeave={handleMouseUp}>
                            <div
                                    className="relative w-full aspect-square bg-gray-700 rounded-lg p-2"
                                    onMouseMove={handleMouseMove}
                                >
                                    <CharacterCanvas 
                                        student={student}
                                        allBodies={allBodies}
                                        equipment={equipment}
                                        allHairstyles={allArmor.filter(a=>a.slot === 'Hairstyle') as ArmorPiece[]}
                                        allArmor={allArmor}
                                        equippedPet={equippedPet}
                                        onMouseDown={handlePetMouseDown}
                                        activePieceId={activePiece?.id || null}
                                        isPreviewMode={isPreviewMode}
                                        localPetTransforms={localPetTransforms}
                                        selectedStaticAvatarUrl={selectedStaticAvatarUrl}
                                    />

                                    <div className="absolute top-0 right-0 h-full p-2 z-20">
                                        <Collapsible
                                            open={isControlsOpen}
                                            onOpenChange={setIsControlsOpen}
                                            className="relative h-full"
                                        >
                                            <CollapsibleTrigger asChild>
                                                <Button variant="secondary" size="icon" className="absolute top-0 -left-12">
                                                    {isControlsOpen ? <ChevronsRight /> : <ChevronsLeft />}
                                                </Button>
                                            </CollapsibleTrigger>
                                            <CollapsibleContent asChild>
                                                <Card className="w-64 h-full bg-background/80 backdrop-blur-sm flex flex-col">
                                                    <CardHeader>
                                                        <CardTitle>Controls</CardTitle>
                                                        <div className="flex items-center space-x-2 pt-2">
                                                            <Label htmlFor="preview-mode" className="flex items-center gap-1 cursor-pointer"><Eye className="h-4 w-4"/> Preview</Label>
                                                            <Switch id="preview-mode" checked={isPreviewMode} onCheckedChange={setIsPreviewMode} />
                                                        </div>
                                                    </CardHeader>
                                                    <ScrollArea className="flex-grow">
                                                        <CardContent className="space-y-4">
                                                            <div className="space-y-1">
                                                            <p className="text-sm text-muted-foreground">Click a pet on the canvas to select it for editing.</p>
                                                            </div>
                                                            {activePetTransform ? (
                                                                <div className="space-y-4 animate-in fade-in-50">
                                                                    <p className="font-bold text-center">Editing: <span className="text-primary">{activePiece?.name}</span></p>
                                                                    <div className="space-y-2">
                                                                        <Label htmlFor="x-pos">X Position: {activePetTransform.x.toFixed(2)}%</Label>
                                                                        <Slider id="x-pos" value={[activePetTransform.x]} onValueChange={([val]) => handlePetSliderChange('x', val)} min={0} max={100} step={0.1} disabled={isPreviewMode}/>
                                                                    </div>
                                                                    <div className="space-y-2">
                                                                        <Label htmlFor="y-pos">Y Position: {activePetTransform.y.toFixed(2)}%</Label>
                                                                        <Slider id="y-pos" value={[activePetTransform.y]} onValueChange={([val]) => handlePetSliderChange('y', val)} min={0} max={100} step={0.1} disabled={isPreviewMode}/>
                                                                    </div>
                                                                    <div className="space-y-2">
                                                                        <Label htmlFor="scale">Scale: {activePetTransform.scale.toFixed(1)}%</Label>
                                                                        <Slider id="scale" value={[activePetTransform.scale]} onValueChange={([val]) => handlePetSliderChange('scale', val)} min={10} max={150} step={0.5} disabled={isPreviewMode}/>
                                                                    </div>
                                                                    <div className="space-y-2">
                                                                        <Label htmlFor="rotation">Rotation: {activePetTransform.rotation || 0}°</Label>
                                                                        <Slider id="rotation" value={[activePetTransform.rotation || 0]} onValueChange={([val]) => handlePetSliderChange('rotation', val)} min={-180} max={180} step={1} disabled={isPreviewMode} />
                                                                    </div>
                                                                </div>
                                                            ) : (
                                                                <p className="text-sm text-muted-foreground text-center">Select a pet to see its controls.</p>
                                                            )}
                                                        </CardContent>
                                                    </ScrollArea>
                                                </Card>
                                            </CollapsibleContent>
                                        </Collapsible>
                                    </div>
                            </div>
                            {equipment.bodyId && (
                                    <div className="flex justify-between items-center w-full max-w-sm mt-2 mx-auto">
                                        <Button variant="outline" onClick={() => handleBodyCycle('prev')}>
                                            <ArrowLeft className="h-5 w-5" />
                                        </Button>
                                        <span className="font-semibold">{allBodies.find(b => b.id === equipment.bodyId)?.name || 'Body Type'}</span>
                                        <Button variant="outline" onClick={() => handleBodyCycle('next')}>
                                            <ArrowRight className="h-5 w-5" />
                                        </Button>
                                    </div>
                                )}
                            </div>
                        </div>
                        <div className="mt-8">
                            <Card>
                                <CardHeader>
                                    <CardTitle>Or, Choose from a Pre-Made Avatar You Have Unlocked!</CardTitle>
                                    <CardDescription>Select one of your unlocked static avatars. This will unequip any custom items.</CardDescription>
                                </CardHeader>
                                <CardContent>
                                    {renderStaticAvatarGroups()}
                                </CardContent>
                            </Card>
                        </div>
                    </div>
                </main>
            </div>
        </TooltipProvider>
    );
}
