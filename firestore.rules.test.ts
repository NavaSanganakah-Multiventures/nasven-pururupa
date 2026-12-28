// NASVEN Pururupa — Firestore Rules Security Test Spec (Emulator Suite)
// NOTE: Run against the Firebase Emulator Suite (`@firebase/rules-unit-testing`) when approved.
// Pure payload validation and sanitization tests live in `lib/firebase-validation.test.ts`.

export const DIRTY_DOZEN_CASES = [
  { id: 1, name: 'Cross-user project read', path: '/users/userB/projects/proj_1', expect: 'PERMISSION_DENIED' },
  { id: 2, name: 'User collection list scrape', path: '/users', expect: 'PERMISSION_DENIED' },
  { id: 3, name: 'Unverified email write', path: '/users/userA/projects/proj_1', expect: 'PERMISSION_DENIED' },
  { id: 4, name: 'Shadow field on UserProfile create (isAdmin: true)', path: '/users/userA', expect: 'PERMISSION_DENIED' },
  { id: 5, name: 'Shadow field on Project update (role: owner)', path: '/users/userA/projects/proj_1', expect: 'PERMISSION_DENIED' },
  { id: 6, name: 'ConsentEvent update/delete tampering', path: '/users/userA/consentHistory/evt_1', expect: 'PERMISSION_DENIED' },
  { id: 7, name: 'ID Poisoning (>128 chars or invalid symbol)', path: '/users/userA/projects/bad$id', expect: 'PERMISSION_DENIED' },
  { id: 8, name: 'Client-forged createdAt timestamp', path: '/users/userA/projects/proj_1', expect: 'PERMISSION_DENIED' },
  { id: 9, name: 'Oversized subtitles array (201 items)', path: '/users/userA/projects/proj_1', expect: 'PERMISSION_DENIED' },
  { id: 10, name: 'Value poisoning on aspectRatio (21:9)', path: '/users/userA/projects/proj_1', expect: 'PERMISSION_DENIED' },
  { id: 11, name: 'Job state shortcutting (create as completed)', path: '/users/userA/jobs/job_1', expect: 'PERMISSION_DENIED' },
  { id: 12, name: 'Mutating terminal job (cancelled/completed)', path: '/users/userA/jobs/job_1', expect: 'PERMISSION_DENIED' },
] as const;
