
'use client';

import { StudentBar } from './student-bar';
import type { Student, QuestHub, Chapter, Company } from '@/lib/data';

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
}

export function StudentListAsRows({ students, selectedStudents, onSelectStudent, teacherUid, onSendMessage, hubs, chapters, companies, onlineUids }: StudentListAsRowsProps) {
  if (students.length === 0) {
    return (
      <div className="flex items-center justify-center h-24 border-2 border-dashed rounded-lg">
        <p className="text-muted-foreground">No students in this group.</p>
      </div>
    )
  }

  return (
    <div className="space-y-2">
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
        />
      ))}
    </div>
  );
}
