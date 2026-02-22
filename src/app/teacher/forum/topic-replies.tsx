'use client';

import { doc, updateDoc } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import { TopicReplies } from '@/components/forum/topic-replies';
import type { TopicRepliesProps } from '@/components/forum/topic-replies';

export function TeacherForumTopicReplies(props: TopicRepliesProps) {
  const handleEditReply = async (replyId: string, newContent: string) => {
    const replyRef = doc(db, 'teachers', props.teacherUid, 'forumTopics', props.topic.id, 'replies', replyId);
    await updateDoc(replyRef, { content: newContent });
  };
  return <TopicReplies {...props} onEditReply={handleEditReply} />;
}

// Keep the same export name so call sites do not need to change.
export { TeacherForumTopicReplies as TopicReplies };
