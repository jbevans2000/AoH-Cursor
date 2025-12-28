

'use client';

import { collection, addDoc, updateDoc, deleteDoc, doc, serverTimestamp, getDocs, writeBatch, query, where, arrayRemove } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import type { ArmorPiece } from '@/lib/forge';
import type { Student } from '@/lib/data';

type CreateArmorPieceInput = Omit<ArmorPiece, 'id' | 'createdAt'>;
type UpdateArmorPieceInput = Partial<ArmorPiece> & { id: string };


interface ActionResponse {
  success: boolean;
  message?: string;
  error?: string;
}

export async function addArmorPiece(armorData: CreateArmorPieceInput): Promise<ActionResponse> {
  const { name, description, imageUrl, slot, classRequirement } = armorData;
  if (!name || !description || !imageUrl || !slot || !classRequirement) {
    return { success: false, error: 'Missing required armor data.' };
  }
  
  if (slot === 'chest' || slot === 'legs' || slot === 'hands' || slot === 'feet' || slot === 'Helmet') {
      if (!armorData.modularImageUrlMale || !armorData.modularImageUrlFemale) {
          return { success: false, error: 'This armor slot requires both male and female modular images.' };
      }
      armorData.modularImageUrl = armorData.modularImageUrlMale; // Use male as primary for backend validation
  } else if (slot !== 'Pet' && slot !== 'Hairstyle' && !armorData.modularImageUrl) {
      return { success: false, error: 'A primary modular image is required for this slot.' };
  }


  try {
    const armorRef = collection(db, 'armorPieces');
    await addDoc(armorRef, {
        ...armorData,
        setName: armorData.setName || '',
        levelRequirement: Number(armorData.levelRequirement) || 1,
        goldCost: Number(armorData.goldCost) || 0,
        isPublished: armorData.isPublished || false,
        modularImageUrl: armorData.modularImageUrl || '',
        modularImageUrlMale: armorData.modularImageUrlMale || '',
        modularImageUrlFemale: armorData.modularImageUrlFemale || '',
        modularImageUrl2: armorData.modularImageUrl2 || '',
        createdAt: serverTimestamp(),
    });
    return { success: true, message: 'Armor piece added to the forge.' };
  } catch (error: any) {
    console.error('Error adding armor piece: ', error);
    return { success: false, error: error.message || 'Failed to create armor piece.' };
  }
}

export async function updateArmorPiece(armorData: UpdateArmorPieceInput): Promise<ActionResponse> {
  if (!armorData.id) {
    return { success: false, error: 'Armor piece ID is required for an update.' };
  }
  try {
    const armorRef = doc(db, 'armorPieces', armorData.id);
    const { id, ...dataToUpdate } = armorData;
    await updateDoc(armorRef, dataToUpdate);
    return { success: true, message: 'Armor piece updated successfully.' };
  } catch (error: any) {
    console.error('Error updating armor piece: ', error);
    return { success: false, error: error.message || 'Failed to update armor piece.' };
  }
}

export async function deleteArmorPiece(armorId: string): Promise<ActionResponse> {
    if (!armorId) {
        return { success: false, error: 'Armor piece ID is required.' };
    }
    
    const batch = writeBatch(db);

    try {
        // 1. Delete the main armor piece document
        const armorRef = doc(db, 'armorPieces', armorId);
        batch.delete(armorRef);

        // 2. Find and update all students who own this armor
        const teachersSnapshot = await getDocs(collection(db, 'teachers'));

        for (const teacherDoc of teachersSnapshot.docs) {
            const studentsRef = collection(teacherDoc.ref, 'students');
            const q = query(studentsRef, where('ownedArmorIds', 'array-contains', armorId));
            const studentsSnapshot = await getDocs(q);
            
            studentsSnapshot.forEach(studentDoc => {
                const studentRef = studentDoc.ref;
                const studentData = studentDoc.data() as Student;
                const updates: { [key: string]: any } = {
                    ownedArmorIds: arrayRemove(armorId)
                };

                // Check and unequip from every possible slot
                if (studentData.equippedHeadId === armorId) updates.equippedHeadId = null;
                if (studentData.equippedShouldersId === armorId) updates.equippedShouldersId = null;
                if (studentData.equippedChestId === armorId) updates.equippedChestId = null;
                if (studentData.equippedHandsId === armorId) updates.equippedHandsId = null;
                if (studentData.equippedLegsId === armorId) updates.equippedLegsId = null;
                if (studentData.equippedFeetId === armorId) updates.equippedFeetId = null;
                if (studentData.equippedPetId === armorId) updates.equippedPetId = null;

                batch.update(studentRef, updates);
            });
        }
        
        // 3. Commit all deletions and updates
        await batch.commit();

        return { success: true, message: 'Armor piece deleted and removed from all student inventories.' };
    } catch (error: any) {
        console.error("Error deleting armor piece and updating students:", error);
        return { success: false, error: 'Failed to delete armor piece. ' + error.message };
    }
}


