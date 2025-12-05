
'use client';

import React, { createContext, useState, useContext, useEffect, useMemo } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { collection, onSnapshot, query, orderBy, doc, getDoc } from 'firebase/firestore';
import { auth, db } from '@/lib/firebase';
import type { Guild } from '@/lib/data';

interface GuildContextType {
  guilds: Guild[];
  activeGuild: Guild | null;
  setActiveGuild: (guildId: string) => void;
  isLoading: boolean;
}

const GuildContext = createContext<GuildContextType>({
  guilds: [],
  activeGuild: null,
  setActiveGuild: () => {},
  isLoading: true,
});

export function useGuild() {
  return useContext(GuildContext);
}

export function GuildProvider({ children }: { children: React.ReactNode }) {
  const [guilds, setGuilds] = useState<Guild[]>([]);
  const [activeGuildId, setActiveGuildId] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [user, setUser] = useState<User | null>(null);
  const [mainTeacherUid, setMainTeacherUid] = useState<string | null>(null);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (currentUser) => {
      setUser(currentUser);
      if (currentUser) {
        const teacherDocRef = doc(db, 'teachers', currentUser.uid);
        const teacherDocSnap = await getDoc(teacherDocRef);
        if (teacherDocSnap.exists()) {
            const data = teacherDocSnap.data();
            if (data.accountType === 'co-teacher' && data.mainTeacherUid) {
                setMainTeacherUid(data.mainTeacherUid);
            } else {
                setMainTeacherUid(currentUser.uid);
            }
        }
      } else {
        setMainTeacherUid(null);
      }
    });
    return () => unsubscribe();
  }, []);

  useEffect(() => {
    if (!mainTeacherUid) {
        setIsLoading(false);
        setGuilds([]);
        return;
    }
    setIsLoading(true);
    const guildsRef = collection(db, 'teachers', mainTeacherUid, 'guilds');
    const q = query(guildsRef, orderBy('createdAt', 'asc'));

    const unsubscribe = onSnapshot(q, async (snapshot) => {
      const mainTeacherRef = doc(db, 'teachers', mainTeacherUid);
      const mainTeacherSnap = await getDoc(mainTeacherRef);
      const mainTeacherData = mainTeacherSnap.exists() ? mainTeacherSnap.data() : { name: "Primary Guild" };

      const primaryGuild: Guild = {
        id: 'primary',
        name: mainTeacherData.className || 'Primary Guild',
        isPrimary: true,
      };

      const fetchedGuilds = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as Guild));
      const allGuilds = [primaryGuild, ...fetchedGuilds];
      setGuilds(allGuilds);

      // Set active guild
      const storedGuildId = localStorage.getItem('activeGuildId');
      if (storedGuildId && allGuilds.some(g => g.id === storedGuildId)) {
        setActiveGuildId(storedGuildId);
      } else {
        setActiveGuildId('primary'); // Default to primary
      }
      setIsLoading(false);
    });

    return () => unsubscribe();
  }, [mainTeacherUid]);

  const activeGuild = useMemo(() => guilds.find(g => g.id === activeGuildId) || null, [guilds, activeGuildId]);

  const setActiveGuildHandler = (guildId: string) => {
    setActiveGuildId(guildId);
    localStorage.setItem('activeGuildId', guildId);
  };

  const value = {
    guilds,
    activeGuild,
    setActiveGuild: setActiveGuildHandler,
    isLoading,
  };

  return (
    <GuildContext.Provider value={value}>
      {children}
    </GuildContext.Provider>
  );
}
