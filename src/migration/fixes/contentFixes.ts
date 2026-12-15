import { ROOT_BOOK_SLUG } from '../constants'
import type { AltDictionary, FixLocale, Translation } from './translate'

/**
 * One review to correct, found by the file name of its card picture as the legacy site had it (the import adds a hash
 * to it, see `hashedFilename`): no two reviews share a card, while some share an alt text.
 */
export type ReviewFix = {
  card: string
  /** Its Thai alt text as imported (or `newAlt`, once written): the review is left alone when it has another one. */
  alt: string
  /** Its categories by code, in this order. */
  categories?: string[]
  /** Its Thai tags, in this order. */
  tags?: string[]
  /** Its corrected Thai alt text. */
  newAlt?: string
}

export type BookFixes = {
  reviews: ReviewFix[]
  /** A category to add to the filter, in the group that has `after`, right after it. */
  addToFilter: Array<{ code: string; after: string }>
  /** Categories to delete once no review uses them. */
  removeUnused: string[]
}

export type ContentFixes = {
  /** Default title and description of the site for the languages that have none. */
  settings: Record<FixLocale, { metaTitle: string; metaDescription: string }>
  /** Thai tags spelled two ways: the spelling to keep. */
  thTagRenames: Record<string, string>
  /** Thai labels of categories to correct. */
  thLabelRenames: Record<string, string>
  /** Tags and category labels by their Thai text: every other language takes these. */
  terms: Record<string, Translation>
  /** Filter group headings by their Thai text. */
  groupTerms: Record<string, Translation>
  alt: AltDictionary
  books: Record<string, BookFixes>
}

/** Tags and filter options of the reviews pages, by their Thai text. */
const TERMS: Record<string, Translation> = {
  'ฟิลเลอร์ใต้ตา': { en: 'Under eye filler', cn: '眼下玻尿酸' },
  'ฟิลเลอร์ขมับ': { en: 'Temple filler', cn: '太阳穴玻尿酸' },
  'ฟิลเลอร์หน้าแก้ม': { en: 'Cheek filler', cn: '苹果肌玻尿酸' },
  'ฟิลเลอร์ร่องแก้ม': { en: 'Laugh line filler', cn: '法令纹玻尿酸' },
  'ฟิลเลอร์แก้มตอบ': { en: 'Sunken cheek filler', cn: '脸颊凹陷玻尿酸' },
  // The English names of these two are the ones the clinic's own review pictures print.
  'ฟิลเลอร์ร่องน้ำหมาก': { en: 'Betel nut groove filler', cn: '口周玻尿酸' },
  'ฟิลเลอร์หน้าผาก': { en: 'Forehead filler', cn: '前额玻尿酸' },
  'ฟิลเลอร์มุมปาก': { en: 'Marionette line filler', cn: '嘴角玻尿酸' },
  'ฟิลเลอร์ยกหน้า': { en: 'Facelift filler', cn: '面部提升玻尿酸' },
  'ฟิลเลอร์คาง': { en: 'Chin filler', cn: '下巴玻尿酸' },
  'ฟิลเลอร์ปาก': { en: 'Lip filler', cn: '嘴唇玻尿酸' },
  'Indian Line': { en: 'Indian Line', cn: '印第安纹玻尿酸' },
  Midface: { en: 'Midface', cn: '面中玻尿酸' },
  'โบท็อกซ์ลดกราม': { en: 'Jaw Reducing Botox', cn: '下颌缘（咬肌）肉毒素' },
  'โบท็อกซ์ลดริ้วรอย': { en: 'Wrinkle Reducing Botox', cn: '除皱肉毒素' },
  'ร้อยไหม': { en: 'Thread Lifting', cn: '埋线提升' },
  'ร้อยไหมก้างปลา': { en: 'Barbed Thread', cn: '锯齿线雕' },
  'Hifu Ultraformer III': { en: 'Hifu Ultraformer III', cn: '7D 聚拉提' },
  'Ulthera SPT': { en: 'Ulthera SPT', cn: '美版超声刀' },
  'Thermage ทั่วหน้า': { en: 'Thermage (Full facial area)', cn: '全脸热玛吉' },
  'Thermage ตา': { en: 'Thermage (Eye)', cn: '眼周热玛吉' },
  Sculptra: { en: 'Sculptra', cn: '童颜针' },
  'ดริปวิตามิน': { en: 'IV Vitamin Drip', cn: '美白维生素点滴' },
  'ปากกาลดน้ำหนัก': { en: 'Weight Loss Pen', cn: '减肥针' },
  'Sylfirm Xtra': { en: 'Sylfirm Xtra', cn: 'Sylfirm Xtra' },
  'Sylfirm Xtra 1 ครั้ง': { en: 'Sylfirm Xtra 1 session', cn: 'Sylfirm Xtra 1次' },
}

/** Names that only the alt texts use: short forms, and treatments written with their product. */
const ALT_ONLY_TERMS: Record<string, Translation> = {
  'ร่องแก้ม': TERMS['ฟิลเลอร์ร่องแก้ม'],
  'มุมปาก': TERMS['ฟิลเลอร์มุมปาก'],
  'คาง': TERMS['ฟิลเลอร์คาง'],
  'Mid Face': TERMS.Midface,
  'โบท็อกซ์กราม': TERMS['โบท็อกซ์ลดกราม'],
  'โบท็อกซ์ริ้วรอย': TERMS['โบท็อกซ์ลดริ้วรอย'],
  Hifu: { en: 'Hifu', cn: '7D 聚拉提' },
  'Hifu ใต้ตาร่องแก้ม': { en: 'Hifu (under eyes and laugh lines)', cn: '7D 聚拉提（眼下及法令纹）' },
  'Ultraformer III': { en: 'Ultraformer III', cn: '7D 聚拉提' },
  Ulthera: { en: 'Ulthera', cn: '美版超声刀' },
  'ร้อยไหม Mint Lift': { en: 'Mint Lift Thread Lifting', cn: 'Mint Lift 埋线提升' },
  'ร้อยไหม PCL': { en: 'PCL Thread Lifting', cn: '线雕 PCL' },
  'ร้อยไหม PCL ปรับหน้าเรียว': { en: 'PCL Thread Lifting for a slimmer face', cn: '线雕 PCL 瘦脸' },
}

/**
 * Corrections of the content the legacy site carried, written after every import (`migrate:legacy`) and by
 * `migrate:fixes` on a database imported before them. Each one only sets a value, so running them again changes nothing.
 */
export const CONTENT_FIXES: ContentFixes = {
  settings: {
    en: {
      metaTitle: 'V Square Clinic | Aesthetic Clinic for Facial Contouring by Highly Experienced Doctors',
      metaDescription:
        'V Square Clinic is an aesthetic clinic for facial contouring, cared for by a team of highly experienced doctors. We focus on safety and beautiful, natural-looking results, with 22 branches across Bangkok and its vicinity.',
    },
    cn: {
      metaTitle: 'V Square Clinic 医美诊所｜面部轮廓塑形｜资深医生团队',
      metaDescription: 'V Square Clinic 医美诊所，专注面部轮廓塑形，由经验丰富的医生团队为您服务。我们注重安全，效果美观自然，在曼谷及周边地区设有22家分店。',
    },
  },
  thTagRenames: { 'Mid Face': 'Midface' },
  thLabelRenames: {
    'thermage ทั่วหน้า': 'Thermage ทั่วหน้า',
    'thermage ตา': 'Thermage ตา',
    // Categories made from a review class that no filter option has are labelled with their code.
    'filler-sunkencheek': 'ฟิลเลอร์แก้มตอบ',
    sculptra: 'Sculptra',
  },
  terms: TERMS,
  groupTerms: {
    'โปรแกรมฉีดฟิลเลอร์': { en: 'Filler Programs', cn: '玻尿酸项目' },
    'โปรแกรมฉีดโบท็อกซ์': { en: 'Botox Programs', cn: '肉毒素项目' },
    'ร้อยไหม': { en: 'Thread Lifting', cn: '埋线（线雕）项目' },
    'Hifu Ultraformer III': { en: 'Hifu Ultraformer III', cn: '7D 聚拉提' },
    'Ulthera SPT': { en: 'Ulthera SPT', cn: '美版超声刀' },
    Thermage: { en: 'Thermage', cn: '五代热玛吉' },
    'วิตามิน': { en: 'Vitamin', cn: '维生素' },
    'ลดน้ำหนัก': { en: 'Weight Loss', cn: '减肥' },
    'โปรแกรมเลเซอร์': { en: 'Laser Programs', cn: '激光项目' },
  },
  alt: {
    prefix: { th: 'รีวิว ', en: 'Review: ', cn: '案例：' },
    terms: { ...TERMS, ...ALT_ONLY_TERMS },
    doctors: { 'ย้งยี้': 'Yongyee', 'อิ๊งค์': 'Ink', 'กันต์': 'Kan' },
  },
  books: {
    [ROOT_BOOK_SLUG]: {
      // Categories that leave out a treatment the tags name; alt texts and tags that differ from the review's picture.
      reviews: [
        {
          card: '07-PV-VSQ23A011_เคสหมอเบนซ์_คุณเก่ง-350x265-1.jpg',
          alt: 'รีวิว ฟิลเลอร์ยกหน้า 3 CC + ฟิลเลอร์ใต้ตา 3 CC + ฟิลเลอร์ร่องแก้ม 2 CC + Ultraformer III 800 Line',
          categories: ['filler-facelift', 'filler-undereye', 'filler-cheek', 'hifu'],
        },
        {
          card: '21-PV-VSQ23A088_หมอเพลิน-พี่ปาล์ม-Instinct-350x265-1.jpg',
          alt: 'รีวิว ฟิลเลอร์ใต้ตา 4 CC + ฟิลเลอร์หน้าแก้ม 4 CC + ฟิลเลอร์ร่องแก้ม 2 CC',
          categories: ['filler-undereye', 'filler-cheekface', 'filler-cheek'],
        },
        {
          card: '25-PV-VSQ22A029_หมอซี-พี่ยุ้ย-350x265-1.jpg',
          alt: 'รีวิว ฟิลเลอร์ใต้ตา 4 CC + ฟิลเลอร์หน้าแก้ม 4 CC + ฟิลเลอร์ร่องแก้ม 2 CC + ฟิลเลอร์ร่องน้ำหมาก 2 CC + ร้อยไหม 6 เส้น',
          categories: ['filler-undereye', 'filler-cheekface', 'filler-cheek', 'filler-marionette-line', 'thread-lift'],
        },
        { card: '26-PV-VSQ22A007_หมอแอน-คุณปาล์ม-350x265-1.jpg', alt: 'รีวิว ฟิลเลอร์หน้าผาก 4 CC', categories: ['filler-forehead'] },
        {
          card: '27-PV-VSQ22A033_หมอวา-พี่จุ๊-350x265-1.jpg',
          alt: 'รีวิว ฟิลเลอร์ใต้ตา 2 CC + ฟิลเลอร์ร่องแก้ม 3 CC + ฟิลเลอร์ร่องน้ำหมาก 3 CC + ร้อยไหม Mint Lift 4 CC',
          categories: ['filler-undereye', 'filler-cheek', 'filler-marionette-line', 'thread-lift'],
        },
        {
          // The picture reads "Under eyes fillers 3 CC + Chin fillers 1 CC".
          card: '30-PV-VSQ22A049_หมอแอมมี่-น้องซีน-350x265-1.jpg',
          alt: 'รีวิว ฟิลเลอร์ใต้ตา 3 CC',
          newAlt: 'รีวิว ฟิลเลอร์ใต้ตา 3 CC + ฟิลเลอร์คาง 1 CC',
        },
        {
          // The picture reads "Under eyes fillers 2 CC + Laugh line fillers 2 CC + Marionette line flers 1 CC".
          card: '33-PV-VSQ22A070_หมอโน๊ต-ชมพู่-350x265-1.jpg',
          alt: 'รีวิว Hifu 700 Line + ฟิลเลอร์ใต้ตา 2 CC + ฟิลเลอร์ร่องแก้ม 2 CC + ฟิลเลอร์มุมปาก 2 CC + ฟิลเลอร์คาง 1 CC',
          newAlt: 'รีวิว ฟิลเลอร์ใต้ตา 2 CC + ฟิลเลอร์ร่องแก้ม 2 CC + ฟิลเลอร์มุมปาก 1 CC',
        },
        {
          card: '47-PV-VSQ23A084_หมอปัณณ์-แม่น้ำใจ-350x265-1.jpg',
          alt: 'รีวิว ฟิลเลอร์ใต้ตา 5 CC + ฟิลเลอร์หน้าแก้ม 5 CC + Indian Line 2 CC + ฟิลเลอร์แก้มตอบ 2 CC',
          categories: ['filler-undereye', 'filler-cheekface', 'filler-sunkencheek'],
        },
        {
          // The picture reads "Under eye filler 2 CC + Mid Face 2 CC + Laugh line fillers 1 CC + Lip fillers 1 CC".
          card: 'เคส2_เคสหมอแอมมี่_คุณเก๋_350x265px.jpg',
          alt: 'รีวิว ฟิลเลอร์ใต้ตา 2 CC + ร่องแก้ม 1 CC',
          newAlt: 'รีวิว ฟิลเลอร์ใต้ตา 2 CC + Midface 2 CC + ฟิลเลอร์ร่องแก้ม 1 CC + ฟิลเลอร์ปาก 1 CC',
        },
        {
          // The picture reads "Under eye filler 1 CC per side + Thread Lifting 3 per side": plain threads, not barbed.
          card: '31_TF18_ฟิลเลอร์ใ้ต้ตาข้างละ-1-CCร้อยไหมข้างละ-3-เส้น_หลังทำ1สัปดาห์.jpg',
          alt: 'รีวิว ฟิลเลอร์ใต้ตา 2 CC + ร้อยไหม 6 เส้น',
          tags: ['ฟิลเลอร์ใต้ตา', 'ร้อยไหม'],
          categories: ['filler-undereye', 'thread-lift'],
        },
        {
          // The picture reads "… + Barbed Thread 10 Lines", as the tags have it.
          card: '03_แม่น้องเชอ-beforeafter-2.jpg',
          alt: 'รีวิว ฟิลเลอร์ใต้ตา 3 CC + ฟิลเลอร์ร่องแก้ม 2 CC + ร้อยไหม 10 เส้น',
          newAlt: 'รีวิว ฟิลเลอร์ใต้ตา 3 CC + ฟิลเลอร์ร่องแก้ม 2 CC + ร้อยไหมก้างปลา 10 เส้น',
        },
        {
          card: 'เคส17_เคสหมอพิม_เคสรีวิว.jpg',
          alt: 'รีวิว ฟิลเลอร์ใต้ตา 4 CC + ฟิลเลอร์ร่องแก้ม 2 CC + ฟิลเลอร์หน้าแก้ม 2 CC',
          categories: ['filler-undereye', 'filler-cheek', 'filler-cheekface'],
        },
        {
          card: 'เคส26_29_เคสหมอวา-คุณนุ๊ก.jpg',
          alt: 'รีวิว ฟิลเลอร์ใต้ตา 2 CC + ฟิลเลอร์ร่องแก้ม 2 CC + ฟิลเลอร์แก้มตอบ 2 CC + ฟิลเลอร์คาง 1 CC',
          categories: ['filler-undereye', 'filler-cheek', 'filler-sunkencheek', 'filler-chin'],
        },
        {
          card: '06_HF02_ใต้ตาร่องแก้ม-300-Lineฟิลเลอร์ใต้ตา-2-ccร่องแก้ม-1-CC.jpg',
          alt: 'รีวิว Hifu ใต้ตาร่องแก้ม 300 Line + ฟิลเลอร์ใต้ตา 2 CC + ฟิลเลอร์ร่องแก้ม 1 CC',
          categories: ['hifu', 'filler-undereye', 'filler-cheek'],
        },
        {
          card: '49_เคสหมอบาส-หมอดู.jpg',
          alt: 'รีวิว Hifu 700 Line + ฟิลเลอร์ใต้ตา 2 CC + ฟิลเลอร์ร่องแก้ม 2 CC + ฟิลเลอร์มุมปาก 2 CC + ฟิลเลอร์คาง 1 CC',
          categories: ['hifu', 'filler-undereye', 'filler-cheek', 'filler-mouth', 'filler-chin'],
        },
        {
          card: 'เคส35_เคสพี่เบส-beforeafter-ฟิลเลอร์ใต้ตา.jpg',
          alt: 'รีวิว ฟิลเลอร์ใต้ตา 3 CC + ฟิลเลอร์แก้มตอบ 4 CC',
          categories: ['filler-undereye', 'filler-sunkencheek'],
        },
        {
          card: 'เคส45_63_F38_ฟิลเลอร์ขมับ-1-CC_ด้านหน้า.jpg',
          alt: 'รีวิว ฟิลเลอร์ขมับ 2 CC + ฟิลเลอร์ใต้ตา 2 CC + ฟิลเลอร์แก้มตอบ 2 CC',
          categories: ['filler-temple', 'filler-undereye', 'filler-sunkencheek'],
        },
        {
          card: 'เคส60_Case60.jpg',
          alt: 'รีวิว ฟิลเลอร์ใต้ตา 1 CC + ฟิลเลอร์ร่องแก้ม 2 CC + ฟิลเลอร์ปาก 1 CC + Ulthera 200 Line + Hifu 200 Line',
          categories: ['filler-undereye', 'filler-cheek', 'filler-lip', 'ulthera', 'hifu'],
        },
        {
          card: 'เคส63_F51_ฟิลเลอร์แก้มตอบ-ร่องแก้ม-2cc-หน้าตรง-1.jpg',
          alt: 'รีวิว ฟิลเลอร์แก้มตอบ 2 CC + ฟิลเลอร์ร่องแก้ม 2 CC',
          categories: ['filler-sunkencheek', 'filler-cheek'],
        },
      ],
      addToFilter: [{ code: 'filler-sunkencheek', after: 'filler-cheek' }],
      // The class "ultraformer" of one review, which no filter option has: that review now has "hifu".
      removeUnused: ['ultraformer'],
    },
  },
}
