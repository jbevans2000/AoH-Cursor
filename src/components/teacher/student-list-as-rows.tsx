
'use client';

import { StudentBar } from './student-bar';
import type { Student, QuestHub, Chapter, Company, Guild } from '@/lib/data';

interface StudentListAsRowsProps {
  students: Student[];
  selectedStudents: string[];
  onSelectStudent: (uid: string) => void;
  teacherUid: string;
  onSendMessage: (student: Student) => void;
  hubs: QuestHub[];
  chapters: Chapter[];
  companies: Company[];
  onlineUids: string[];
  onAssignGuild: (student: Student) => void;
}

export function StudentListAsRows({ students, selectedStudents, onSelectStudent, teacherUid, onSendMessage, hubs, chapters, companies, onlineUids, onAssignGuild }: StudentListAsRowsProps) {
  if (students.length === 0) {
    return null; // Return null to allow parent grid to handle empty space gracefully
  }

  return (
    <>
      {students.map((student) => (
        <StudentBar
          key={student.uid}
          student={student}
          isSelected={selectedStudents.includes(student.uid)}
          onSelect={() => onSelectStudent(student.uid)}
          teacherUid={teacherUid}
          onSendMessage={onSendMessage}
          hubs={hubs}
          chapters={chapters}
          companies={companies}
          isOnline={onlineUids.includes(student.uid)}
          onAssignGuild={onAssignGuild}
        />
      ))}
    </>
  );
}
