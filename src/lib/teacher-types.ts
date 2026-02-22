/**
 * Shared teacher-related types. Used by profile page, teacher header, and dashboard.
 */
export const allPermissions = {
  canEditProfile: { label: "Edit Profile", default: true },
  canManageQuests: { label: "Manage Quests & Chapters", default: true },
  canManageBattles: { label: "Manage Boss Battles", default: true },
  canManageRewards: { label: "Manage Guild Rewards Store", default: true },
  canManageStudents: { label: "Manage Students (Edit, Award, etc.)", default: true },
  canManageCompanies: { label: "Manage Companies", default: true },
  canManageDuels: { label: "Manage Training Grounds", default: true },
  canManageTools: { label: "Use Classroom Tools", default: true },
  canAccessGuildHall: { label: "Access The Guild Hall", default: true },
  canManageSpecialMissions: { label: "Manage Special Missions", default: true },
  canSetDailyReminder: { label: "Set Daily Reminder", default: true },
  canManageSharedContent: { label: "Share Content to Royal Library", default: true },
  canBulkAddStudents: { label: "Bulk Add Students", default: false },
  canDeleteStudents: { label: "Retire Heroes (Delete Students)", default: false },
} as const;

export type Permissions = Record<keyof typeof allPermissions, boolean>;
