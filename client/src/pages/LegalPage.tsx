import { Link, Navigate, useParams } from 'react-router-dom'
import Shell from '../components/Shell'

const DOCUMENTS = {
  'privacy-policy': {
    title: 'Privacy Policy',
    icon: '🔒',
    intro: 'นโยบายนี้อธิบายว่า PlayLearn จัดเก็บและใช้ข้อมูลอย่างไรในเวอร์ชันปัจจุบัน',
    sections: [
      {
        title: 'ข้อมูลที่จัดเก็บ',
        paragraphs: ['ข้อมูลจะถูกบันทึกเมื่อคุณสมัครสมาชิกหรือใช้ฟีเจอร์ต่าง ๆ ของ PlayLearn เช่น:'],
        bullets: [
          'ข้อมูลบัญชี เช่น ชื่อ อีเมล บทบาท วันเกิด และข้อมูลโรงเรียนที่คุณกรอก',
          'PIN สำหรับเข้าสู่ระบบ และยอด Coins ในบัญชี',
          'รายการโปรด ประวัติคำถามและคำตอบ ประวัติการเล่น และข้อมูลการบ้านที่บันทึกไว้',
          'ข้อมูล Blook ที่เป็นเจ้าของและตัวที่เลือกใช้',
        ],
      },
      {
        title: 'เราใช้ข้อมูลเพื่ออะไร',
        paragraphs: [
          'ใช้เพื่อให้คุณเข้าสู่ระบบ แสดงโปรไฟล์ จัดการความคืบหน้าและ Coins รวมถึงให้ฟีเจอร์เกม ประวัติ และการบ้านทำงานได้',
          'PlayLearn เวอร์ชันปัจจุบันไม่มีระบบโฆษณาหรือการขายข้อมูลส่วนบุคคล',
        ],
      },
      {
        title: 'การจัดเก็บและความปลอดภัย',
        paragraphs: [
          'ข้อมูลบัญชีและข้อมูลการใช้งานหลักจัดเก็บไว้ในพื้นที่ Local Storage ของเบราว์เซอร์บนอุปกรณ์ที่ใช้ ขณะนี้ยังไม่มีระบบบัญชีบนเซิร์ฟเวอร์หรือการซิงก์ข้อมูลข้ามอุปกรณ์',
          'ผู้ที่เข้าถึงเบราว์เซอร์หรืออุปกรณ์เดียวกันอาจเข้าถึงข้อมูลที่บันทึกไว้ได้ กรุณาไม่ใช้ PIN ซ้ำกับบริการอื่น และหลีกเลี่ยงการกรอกข้อมูลอ่อนไหวที่ไม่จำเป็น',
        ],
      },
      {
        title: 'การแบ่งปันข้อมูล',
        paragraphs: [
          'ข้อมูลที่บันทึกในเบราว์เซอร์นี้ไม่ได้ถูกเผยแพร่ไปยังผู้ใช้อื่นโดยอัตโนมัติ หากคุณแบ่งปันหน้าจอหรืออุปกรณ์ ผู้อื่นอาจเห็นข้อมูลที่เปิดอยู่ได้',
        ],
      },
      {
        title: 'การเก็บรักษาและการลบข้อมูล',
        paragraphs: [
          'ข้อมูลจะคงอยู่ในเบราว์เซอร์จนกว่าคุณจะลบข้อมูลของแอปหรือเบราว์เซอร์ การลบบัญชีจากหน้า Settings จะลบข้อมูลเข้าสู่ระบบและข้อมูล Blook ของบัญชีนั้นออกจากอุปกรณ์ แต่ประวัติเกมและการบ้านที่แชร์ไว้จะยังคงอยู่',
        ],
      },
      {
        title: 'การเปลี่ยนแปลงนโยบายและการติดต่อ',
        paragraphs: [
          'หากวิธีจัดเก็บหรือใช้ข้อมูลเปลี่ยนแปลง เราจะปรับปรุงหน้านี้ให้สอดคล้องกับฟีเจอร์ของ PlayLearn',
          'หากมีคำถามเกี่ยวกับข้อมูลส่วนบุคคล ติดต่อได้ที่ patthanunphu.j@ku.th',
        ],
      },
    ],
  },
  'terms-of-service': {
    title: 'Terms of Service',
    icon: '📋',
    intro: 'ข้อกำหนดนี้ช่วยให้ทุกคนใช้ PlayLearn เพื่อการเรียนรู้และเล่นเกมได้อย่างเหมาะสม',
    sections: [
      {
        title: 'การใช้บริการ',
        paragraphs: [
          'คุณสามารถใช้ PlayLearn เพื่อสร้างชุดคำถาม เข้าร่วมเกม ทบทวนบทเรียน และติดตามประวัติการเล่น โปรดใช้งานโดยเคารพผู้อื่นและกฎหมายที่เกี่ยวข้อง',
        ],
        bullets: [
          'ห้ามใช้ระบบเพื่อรบกวนผู้อื่น พยายามเข้าถึงบัญชีหรือข้อมูลของคนอื่น หรือทำให้บริการเสียหาย',
          'ห้ามใส่เนื้อหาที่ละเมิดสิทธิของบุคคลอื่นหรือไม่เหมาะสมกับการเรียนรู้',
        ],
      },
      {
        title: 'บัญชีและข้อมูลในอุปกรณ์',
        paragraphs: [
          'คุณรับผิดชอบต่อชื่อบัญชีและ PIN ของตนเอง บัญชีและข้อมูลหลักของ PlayLearn เวอร์ชันนี้จัดเก็บในเบราว์เซอร์ที่ใช้งาน จึงอาจเข้าถึงไม่ได้เมื่อเปลี่ยนอุปกรณ์หรือล้างข้อมูลเบราว์เซอร์',
          'หากลืม PIN ระบบยังไม่รองรับการส่งลิงก์รีเซ็ตทางอีเมล',
        ],
      },
      {
        title: 'ชุดคำถามและเนื้อหาที่คุณเพิ่ม',
        paragraphs: [
          'คุณยังคงรับผิดชอบต่อข้อความ คำถาม รูปภาพ และข้อมูลที่นำมาใช้ โปรดใช้เฉพาะเนื้อหาที่คุณสร้างเองหรือมีสิทธิ์นำมาใช้ และตรวจสอบความถูกต้องก่อนใช้ในการเรียนหรือสอน',
        ],
      },
      {
        title: 'ประวัติและความพร้อมใช้งาน',
        paragraphs: [
          'คะแนน ประวัติการเล่น และข้อมูลการบ้านอาจขึ้นกับข้อมูลในเบราว์เซอร์และการทำงานของอุปกรณ์ ควรส่งออกหรือสำรองข้อมูลที่ต้องการเก็บไว้ก่อนล้างข้อมูลเบราว์เซอร์',
          'ฟีเจอร์อาจมีการเปลี่ยนแปลง และเราไม่รับประกันว่าบริการจะพร้อมใช้งานโดยไม่มีการหยุดชะงักในทุกเวลา',
        ],
      },
      {
        title: 'การเปลี่ยนแปลงข้อกำหนด',
        paragraphs: [
          'เราอาจปรับปรุงข้อกำหนดให้ตรงกับฟีเจอร์ของ PlayLearn เวอร์ชันใหม่ การใช้งานต่อหลังมีการปรับปรุงหมายถึงคุณรับทราบข้อกำหนดฉบับล่าสุด',
          'หากมีคำถาม ติดต่อได้ที่ patthanunphu.j@ku.th',
        ],
      },
    ],
  },
} as const

type DocumentId = keyof typeof DOCUMENTS

export default function LegalPage() {
  const { documentId } = useParams<{ documentId: string }>()
  if (!documentId || !Object.prototype.hasOwnProperty.call(DOCUMENTS, documentId)) {
    return <Navigate to="/settings" replace />
  }

  const document = DOCUMENTS[documentId as DocumentId]
  return (
    <Shell title={document.title}>
      <div className="legal-document">
        <header className="panel legal-document-header">
          <span className="legal-document-icon" aria-hidden="true">{document.icon}</span>
          <div>
            <p className="legal-document-brand">PlayLearn</p>
            <h1>{document.title}</h1>
            <p className="legal-document-intro">{document.intro}</p>
            <p className="legal-document-updated">อัปเดตล่าสุด 28 ธันวาคม 2569</p>
          </div>
        </header>
        <article className="panel legal-document-content">
          {document.sections.map((section, index) => (
            <section key={section.title} id={`legal-section-${index + 1}`}>
              <h2>{section.title}</h2>
              {section.paragraphs.map((paragraph) => <p key={paragraph}>{paragraph}</p>)}
              {'bullets' in section && (
                <ul>
                  {section.bullets.map((bullet) => <li key={bullet}>{bullet}</li>)}
                </ul>
              )}
            </section>
          ))}
          <Link className="legal-document-back" to="/settings">← กลับไป Settings</Link>
        </article>
      </div>
    </Shell>
  )
}
