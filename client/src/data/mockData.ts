import type { QuestionBank, GameMode, BlookSkin, BlookPack } from '../types'

export const GAME_MODES: { id: GameMode; name: string; emoji: string; desc: string }[] = [
  { id: 'classic', name: 'Classic', emoji: '🎯', desc: 'ตอบเร็ว ได้แต้มเยอะ' },
  { id: 'racing', name: 'Racing', emoji: '🏎️', desc: 'แข่งรถไปเรื่อยๆ' },
  { id: 'goldquest', name: 'Gold Quest', emoji: '💰', desc: 'ล่าทองคำ' },
]

export const MOCK_BANKS: QuestionBank[] = [
  {
    id: 'b1',
    title: 'ความรู้ทั่วไปชั้นประถม',
    description: 'ชุดคำถามทดสอบความรู้ทั่วไปสำหรับนักเรียนชั้นประถมศึกษา',
    author: 'ครูสมศักดิ์',
    plays: 1250,
    isPublic: true,
    verified: true,
    cover: 'linear-gradient(135deg,#4d88ff,#2868e3)',
    editedAt: Date.now() - 3 * 24 * 60 * 60 * 1000,
    questions: [
      {
        id: 'q1',
        text: 'ประเทศไทยมีจำนวนจังหวัดทั้งหมดกี่จังหวัด?',
        timeLimit: 20,
        answers: [
          { id: 'a1', text: '76 จังหวัด', correct: true },
          { id: 'a2', text: '77 จังหวัด', correct: false },
          { id: 'a3', text: '75 จังหวัด', correct: false },
          { id: 'a4', text: '78 จังหวัด', correct: false },
        ],
      },
      {
        id: 'q2',
        text: 'สัตว์ชนิดใดเป็นสัญลักษณ์ของประเทศไทย?',
        timeLimit: 15,
        answers: [
          { id: 'a1', text: 'ช้าง', correct: true },
          { id: 'a2', text: 'เสือ', correct: false },
          { id: 'a3', text: 'หมี', correct: false },
          { id: 'a4', text: 'กวาง', correct: false },
        ],
      },
    ],
  },
  {
    id: 'b2',
    title: 'คณิตศาสตร์ ป.6',
    description: 'ทบทวนคณิตศาสตร์ระดับชั้นประถมศึกษาปีที่ 6',
    author: 'ครูอานนท์',
    plays: 890,
    isPublic: true,
    verified: true,
    cover: 'linear-gradient(135deg,#ff8e5e,#ff6f47)',
    editedAt: Date.now() - 12 * 24 * 60 * 60 * 1000,
    questions: [
      {
        id: 'q1',
        text: '15 × 12 เท่ากับเท่าไหร่?',
        timeLimit: 20,
        answers: [
          { id: 'a1', text: '180', correct: true },
          { id: 'a2', text: '160', correct: false },
          { id: 'a3', text: '150', correct: false },
          { id: 'a4', text: '170', correct: false },
        ],
      },
    ],
  },
  {
    id: 'b3',
    title: 'วิทยาศาสตร์ สาระน่ารู้',
    description: 'ความรู้วิทยาศาสตร์เบื้องต้นที่น่าสนใจ',
    author: 'ครูนภา',
    plays: 2100,
    isPublic: true,
    verified: false,
    cover: 'linear-gradient(135deg,#3ed67d,#2bb866)',
    editedAt: Date.now() - 30 * 24 * 60 * 60 * 1000,
    questions: [
      {
        id: 'q1',
        text: 'โลหะที่มีสภาพเหลวที่อุณหภูมิห้องคืออะไร?',
        timeLimit: 25,
        answers: [
          { id: 'a1', text: 'ปรอท', correct: true },
          { id: 'a2', text: 'เหล็ก', correct: false },
          { id: 'a3', text: 'ทองแดง', correct: false },
          { id: 'a4', text: 'อลูมิเนียม', correct: false },
        ],
      },
    ],
  },
  {
    id: 'b4',
    title: 'English Vocabulary',
    description: 'คำศัพท์ภาษาอังกฤษพื้นฐาน',
    author: 'Teacher John',
    plays: 560,
    isPublic: true,
    verified: true,
    cover: 'linear-gradient(135deg,#8e63ff,#5c3dff)',
    editedAt: Date.now() - 6 * 60 * 60 * 1000,
    questions: [
      {
        id: 'q1',
        text: '"Apple" แปลว่าอะไร?',
        timeLimit: 15,
        answers: [
          { id: 'a1', text: 'แอปเปิล', correct: true },
          { id: 'a2', text: 'กล้วย', correct: false },
          { id: 'a3', text: 'ส้ม', correct: false },
          { id: 'a4', text: 'องุ่น', correct: false },
        ],
      },
    ],
  },
  {
    id: 'b5',
    title: 'ประวัติศาสตร์ไทย',
    description: 'สำรวจประวัติศาสตร์ของชาติไทย',
    author: 'ครูประวีณ์',
    plays: 430,
    isPublic: false,
    verified: false,
    cover: 'linear-gradient(135deg,#ff6fa8,#8e63ff)',
    editedAt: Date.now() - 2 * 60 * 60 * 1000,
    questions: [],
  },
  {
    id: 'b6',
    title: 'ภูมิศาสตร์โลก',
    description: 'เรียนรู้แผนที่โลกและประเทศต่างๆ',
    author: 'ครูภูมิ',
    plays: 320,
    isPublic: true,
    verified: false,
    cover: 'linear-gradient(135deg,#00d2d3,#01a3a4)',
    editedAt: Date.now() - 18 * 24 * 60 * 60 * 1000,
    questions: [],
  },
]

export const BLOOK_SKINS: BlookSkin[] = [
  { id: 'Fox', name: 'Fox Spark', emoji: '🦊', badge: 'Starter', price: 0, owned: true },
  { id: 'Panda', name: 'Panda Pop', emoji: '🐼', badge: 'Cute', price: 0, owned: true },
  { id: 'Bot', name: 'Robo Byte', emoji: '🤖', badge: 'Rare Tech', price: 120, owned: false },
  { id: 'Frog', name: 'Froggy Rush', emoji: '🐸', badge: 'Event', price: 80, owned: false },
  { id: 'Cat', name: 'Cat Flash', emoji: '🐱', badge: 'Epic Neon', price: 180, owned: false },
  { id: 'Dragon', name: 'Mini Dragon', emoji: '🐲', badge: 'Hero Flame', price: 300, owned: false },
  { id: 'Wolf', name: 'Moon Wolf', emoji: '🐺', badge: 'Hunter', price: 250, owned: false },
  { id: 'Unicorn', name: 'Unicorn', emoji: '🦄', badge: 'Legend', price: 500, owned: false },
  { id: 'Bunny', name: 'Cotton Bunny', emoji: '🐰', badge: 'Fluffy', price: 100, owned: false },
  { id: 'Tiger', name: 'Tiger Bolt', emoji: '🐯', badge: 'Champ', price: 220, owned: false },
  { id: 'Lion', name: 'Lion King', emoji: '🦁', badge: 'Royal', price: 280, owned: false },
  { id: 'Shark', name: 'Shark Dive', emoji: '🦈', badge: 'Ocean', price: 200, owned: false },
]

export const BLOOK_PACKS: BlookPack[] = [
  { name: 'Starter Pack', skins: ['Fox', 'Panda'] },
  { name: 'Nature Pack', skins: ['Frog', 'Wolf', 'Bunny'] },
  { name: 'Fantasy Pack', skins: ['Dragon', 'Unicorn', 'Lion'] },
  { name: 'Adventure Pack', skins: ['Tiger', 'Cat', 'Bot'] },
  { name: 'Ocean Pack', skins: ['Shark'] },
]
