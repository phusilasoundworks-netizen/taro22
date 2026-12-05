-- TARO22 public CMS foundation. Run once in Supabase SQL Editor.
create table if not exists public.site_settings (
  id boolean primary key default true check (id = true),
  site_name text not null default 'TARO22',
  canonical_origin text not null default 'https://taro22.com',
  support_email text,
  support_url text,
  default_meta_title text,
  default_meta_description text,
  updated_at timestamptz not null default now()
);

create table if not exists public.public_pages (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9][a-z0-9-]{0,100}$'),
  title text not null,
  description text,
  content_json jsonb not null default '[]'::jsonb check (jsonb_typeof(content_json) = 'array'),
  status text not null default 'draft' check (status in ('draft','published','archived')),
  seo_title text,
  seo_description text,
  canonical_path text not null,
  og_image text,
  published_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists public_pages_published_idx on public.public_pages(status, slug) where status='published';

create table if not exists public.public_navigation (
  id uuid primary key default gen_random_uuid(),
  label text not null check (char_length(label) between 1 and 80),
  href text not null check (href like '/%'),
  sort_order integer not null default 0,
  is_visible boolean not null default true,
  updated_at timestamptz not null default now()
);

create table if not exists public.public_faqs (
  id uuid primary key default gen_random_uuid(),
  question text not null check (char_length(question) between 1 and 500),
  answer_json jsonb not null default '[]'::jsonb check (jsonb_typeof(answer_json)='array'),
  sort_order integer not null default 0,
  is_published boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists public_faqs_published_idx on public.public_faqs(is_published, sort_order);

create table if not exists public.legal_documents (
  id uuid primary key default gen_random_uuid(),
  document_type text not null check (document_type in ('privacy','terms')),
  version integer not null,
  content_json jsonb not null default '[]'::jsonb check (jsonb_typeof(content_json)='array'),
  status text not null default 'draft' check (status in ('draft','published','archived')),
  effective_at timestamptz,
  published_at timestamptz,
  created_at timestamptz not null default now(),
  unique(document_type, version)
);

create table if not exists public.content_revisions (
  id bigint generated always as identity primary key,
  entity_type text not null check (entity_type in ('public_pages','public_faqs','site_settings')),
  entity_id uuid,
  action text not null,
  snapshot_json jsonb not null,
  actor text not null default 'platform-owner',
  created_at timestamptz not null default now()
);
create index if not exists content_revisions_entity_idx on public.content_revisions(entity_type, entity_id, created_at desc);

alter table public.site_settings enable row level security;
alter table public.public_pages enable row level security;
alter table public.public_navigation enable row level security;
alter table public.public_faqs enable row level security;
alter table public.legal_documents enable row level security;
alter table public.content_revisions enable row level security;

revoke all on public.site_settings, public.public_pages, public.public_navigation, public.public_faqs, public.legal_documents, public.content_revisions from anon, authenticated;
grant select, insert, update, delete on public.site_settings, public.public_pages, public.public_navigation, public.public_faqs, public.legal_documents, public.content_revisions to service_role;
-- Identity sequence privileges are managed by PostgreSQL for inserts into the identity column.

insert into public.site_settings(id,site_name,canonical_origin,default_meta_title,default_meta_description)
values(true,'TARO22','https://taro22.com','TARO22 – ดูดวงไพ่ทาโรต์ออนไลน์ เปิดไพ่สดแบบเรียลไทม์','แพลตฟอร์มดูดวงไพ่ทาโรต์ออนไลน์ ให้แม่หมอและผู้รับคำปรึกษาเห็นไพ่ใบเดียวกันแบบเรียลไทม์')
on conflict(id) do nothing;

insert into public.public_navigation(label,href,sort_order,is_visible)
select v.label,v.href,v.sort_order,true from (values
 ('หน้าแรก','/',0),('เกี่ยวกับเรา','/about.html',1),('บริการ','/services.html',2),('วิธีใช้งาน','/guide.html',3),('ความเป็นส่วนตัว','/privacy.html',4),('เงื่อนไขการใช้บริการ','/terms.html',5)
) as v(label,href,sort_order)
where not exists(select 1 from public.public_navigation);

-- Initial published CMS records. Existing static pages remain the fallback until this migration is applied.
insert into public.public_pages(slug,title,description,content_json,status,seo_title,seo_description,canonical_path,published_at)
values
('about','เกี่ยวกับ TARO22','พื้นที่สำหรับแม่หมอและผู้รับคำปรึกษา ที่ทำให้การอ่านไพ่ทาโรต์ออนไลน์เป็นประสบการณ์ร่วมกัน แม้อยู่คนละที่',
'[{"type":"heading","text":"แนวคิดของเรา"},{"type":"paragraph","text":"TARO22 พัฒนาขึ้นเพื่อช่วยให้แม่หมอสร้างพื้นที่ให้บริการดูดวงไพ่ทาโรต์ออนไลน์ของตัวเอง มีลิงก์ประจำตัวสำหรับแนะนำบริการ สร้างห้องอ่านไพ่ และเชิญลูกค้าเข้าร่วมด้วยรหัสห้อง"},{"type":"paragraph","text":"ภายในห้อง แม่หมอและลูกค้าสามารถเห็นการเปิดไพ่ชุดเดียวกันแบบเรียลไทม์ แม่หมอเป็นผู้ดำเนินการอ่านไพ่และควบคุมประสบการณ์ในห้อง"},{"type":"heading","text":"เราแยกค่าบริการของแม่หมอออกจากแพลตฟอร์ม"},{"type":"paragraph","text":"ค่าดูดวงเป็นรายได้ของแม่หมอ ลูกค้าชำระค่าบริการให้แม่หมอโดยตรงตามช่องทางที่แม่หมอกำหนด TARO22 ไม่หักส่วนแบ่งจากค่าดูดวงตามรูปแบบบริการปัจจุบัน"},{"type":"paragraph","text":"บริการหรือช่องทางสนับสนุนแพลตฟอร์ม (หากเปิดให้ใช้งาน) จะแยกจากค่าดูดวงของแม่หมออย่างชัดเจน"},{"type":"heading","text":"บทบาทของ TARO22"},{"type":"list","items":["เครื่องมือสำหรับแม่หมอ: โปรไฟล์ส่วนตัว ลิงก์แนะนำบริการ การสร้างห้อง และการจัดการข้อมูลที่เกี่ยวข้องกับบัญชี","ประสบการณ์ร่วมกัน: ลูกค้าเข้าห้องด้วยลิงก์และรหัสห้อง เพื่อร่วมติดตามการเปิดไพ่แบบเรียลไทม์"]},{"type":"notice","text":"TARO22 เป็นแพลตฟอร์มเครื่องมือออนไลน์ ไม่ใช่ผู้ให้คำทำนายแทนแม่หมอ การอ่านไพ่และการให้คำปรึกษาเป็นความรับผิดชอบของผู้ให้บริการแต่ละราย"}]'::jsonb,
'published','เกี่ยวกับ TARO22 | แพลตฟอร์มดูดวงไพ่ทาโรต์ออนไลน์','รู้จัก TARO22 แพลตฟอร์มที่ช่วยให้แม่หมอสร้างห้องดูไพ่ทาโรต์ออนไลน์ และเปิดไพ่ร่วมกับลูกค้าแบบเรียลไทม์','/about.html',now()),
('services','บริการ TARO22','เครื่องมือที่ช่วยให้แม่หมอเริ่มให้บริการอ่านไพ่ทาโรต์ออนไลน์ และให้ลูกค้าเข้าร่วมประสบการณ์ในห้องเดียวกัน',
'[{"type":"heading","text":"ฟีเจอร์ที่ใช้งานได้ในปัจจุบัน"},{"type":"list","items":["โปรไฟล์แม่หมอและลิงก์ส่วนตัว: สร้างบัญชี ตั้งชื่อที่ใช้แสดงต่อลูกค้า เพิ่มข้อมูลแนะนำตัวและช่องทางติดต่อ พร้อมลิงก์เฉพาะสำหรับแชร์บริการ","สร้างห้องอ่านไพ่: แม่หมอที่เข้าสู่ระบบสามารถสร้างห้องใหม่ พร้อมรหัสห้อง 4 หลักสำหรับให้ลูกค้าเข้าร่วม","เปิดไพ่แบบเรียลไทม์: แม่หมอและลูกค้าเห็นสถานะการเปิดไพ่ร่วมกัน โดยแม่หมอเป็นผู้ควบคุมการดำเนินห้อง","บันทึกผลการอ่านไพ่: มีพื้นที่ประวัติการอ่านไพ่สำหรับแม่หมอ เพื่อย้อนดูผลการอ่านที่บันทึกไว้","ช่องทางรับชำระเงินของแม่หมอ: แม่หมอสามารถบันทึกข้อมูลบัญชีธนาคาร พร้อมเพย์ หรือ QR Code เพื่อแจ้งช่องทางรับเงินของตน","เข้าร่วมห้องผ่านมือถือหรือคอมพิวเตอร์: ลูกค้าเปิดลิงก์ห้อง กรอกรหัสห้อง ชื่อ และเบอร์โทรศัพท์ เพื่อเข้าร่วมการอ่านไพ่"]},{"type":"heading","text":"หลักการเรื่องรายได้"},{"type":"paragraph","text":"ค่าดูดวงเป็นรายได้ของแม่หมอโดยตรง ลูกค้าชำระให้แม่หมอตามช่องทางที่แม่หมอแจ้ง TARO22 ไม่หักส่วนแบ่งจากค่าดูดวงตามรูปแบบปัจจุบัน"},{"type":"heading","text":"สิ่งที่ยังไม่เปิดให้ใช้งาน"},{"type":"paragraph","text":"ระบบยืนยันเบอร์โทรศัพท์ด้วย OTP สำหรับลูกค้า การเข้าถึงประวัติลูกค้าด้วยตนเอง ระบบร้านค้าส่วนเสริม และเครื่องมือวิเคราะห์ขั้นสูง ยังไม่ควรถูกถือว่าเป็นฟีเจอร์ที่เปิดใช้งานแล้ว รายการเหล่านี้อาจได้รับการพัฒนาในอนาคต"},{"type":"notice","text":"รายละเอียดและความสามารถของบริการอาจเปลี่ยนแปลงได้ตามการพัฒนา TARO22 จะแสดงฟีเจอร์ที่เปิดใช้งานจริงเป็นหลัก"}]'::jsonb,
'published','บริการ TARO22 | สร้างห้องดูไพ่ทาโรต์ออนไลน์','ดูความสามารถของ TARO22 ตั้งแต่โปรไฟล์แม่หมอ ลิงก์ส่วนตัว การสร้างห้องอ่านไพ่ รหัสห้อง และการเปิดไพ่แบบเรียลไทม์','/services.html',now()),
('guide','คู่มือการใช้งาน TARO22','เริ่มต้นใช้งานทีละขั้น ตั้งแต่การสร้างบัญชีแม่หมอจนถึงการเชิญลูกค้าเข้าห้องอ่านไพ่',
'[{"type":"heading","text":"สำหรับแม่หมอ"},{"type":"list","items":["สมัครบัญชี — เปิดหน้าแรก TARO22 แล้วเลือกสมัครเป็นแม่หมอ กรอกเบอร์โทรศัพท์และตั้งรหัสผ่านตามเงื่อนไขที่ระบบกำหนด","สร้างโปรไฟล์ — กรอกชื่อที่ต้องการแสดงต่อลูกค้า เลือกชื่อเฉพาะสำหรับลิงก์ และเพิ่มข้อมูลแนะนำตัวหรือช่องทางติดต่อที่ต้องการเผยแพร่","แชร์ลิงก์ส่วนตัว — คัดลอกลิงก์โปรไฟล์ของคุณ แล้วส่งให้ลูกค้าผ่านช่องทางที่คุณใช้งาน","สร้างห้อง — เข้าสู่ระบบและสร้างห้องอ่านไพ่ ระบบจะออกรหัสห้อง 4 หลัก","ส่งลิงก์และรหัสห้อง — แชร์ข้อมูลห้องให้ลูกค้าเพื่อเข้าร่วม"]},{"type":"heading","text":"สำหรับลูกค้า"},{"type":"list","items":["เปิดลิงก์ที่แม่หมอส่งให้","กรอกรหัสห้อง 4 หลัก","กรอกชื่อและเบอร์โทรศัพท์เพื่อเข้าร่วม","ติดตามการเปิดไพ่ที่แม่หมอควบคุมแบบเรียลไทม์"]},{"type":"notice","text":"TARO22 ไม่ได้ส่งข้อความหรือลิงก์เชิญลูกค้าแทนแม่หมอ แม่หมอเป็นผู้แชร์ลิงก์ผ่านช่องทางของตนเอง"}]'::jsonb,
'published','คู่มือใช้งาน TARO22 | สำหรับแม่หมอและลูกค้า','วิธีสมัครแม่หมอ สร้างโปรไฟล์ แชร์ลิงก์ สร้างห้องดูไพ่ และวิธีที่ลูกค้าเข้าร่วมอ่านไพ่กับ TARO22','/guide.html',now()),
('privacy','นโยบายความเป็นส่วนตัว','ข้อมูลเกี่ยวกับการเก็บ ใช้ และดูแลข้อมูลส่วนบุคคลเมื่อใช้งานแพลตฟอร์ม TARO22',
'[{"type":"notice","text":"เอกสารฉบับนี้เป็นร่างข้อมูลความเป็นส่วนตัวตามระบบ TARO22 ในปัจจุบัน ควรได้รับการตรวจทานด้านกฎหมายและเติมช่องทางติดต่อผู้ดูแลก่อนประกาศใช้เป็นนโยบายฉบับสมบูรณ์"},{"type":"heading","text":"1. ข้อมูลที่เราเก็บรวบรวม"},{"type":"paragraph","text":"ขึ้นอยู่กับวิธีใช้งาน TARO22 อาจเก็บข้อมูลบัญชีแม่หมอ เบอร์โทรศัพท์ ชื่อและเบอร์โทรศัพท์ที่ลูกค้ากรอกเมื่อเข้าร่วมห้อง ข้อมูลทางเทคนิค รายละเอียดไพ่และผลการอ่าน รวมถึงข้อมูลการรับเงินที่แม่หมอเลือกบันทึก"},{"type":"heading","text":"2. วัตถุประสงค์การใช้ข้อมูล"},{"type":"paragraph","text":"เราใช้ข้อมูลเพื่อสร้างและดูแลบัญชี ยืนยันการเข้าสู่ระบบ สร้างและเชื่อมต่อห้องอ่านไพ่ แสดงผลการอ่านไพ่แก่แม่หมอ จัดการประวัติการให้บริการ และดูแลความปลอดภัยและเสถียรภาพของแพลตฟอร์ม"},{"type":"heading","text":"3. การแยกข้อมูลระหว่างแม่หมอ"},{"type":"paragraph","text":"ข้อมูลลูกค้าที่ลงทะเบียนผ่านห้องจะเชื่อมโยงกับแม่หมอเจ้าของห้อง การเข้าร่วมห้องไม่ได้หมายความว่าลูกค้าได้ยืนยันความเป็นเจ้าของเบอร์โทรศัพท์แล้ว"},{"type":"heading","text":"4. ระยะเวลาการเก็บรักษา"},{"type":"paragraph","text":"ข้อมูลการทำงานของห้องที่เสร็จสิ้นแล้วมีกระบวนการลบข้อมูลห้องชั่วคราวตามกำหนดหลังจากการอ่านเสร็จสิ้น โดยระบบออกแบบให้เก็บผลการอ่านที่บันทึกไว้ในประวัติของแม่หมอแยกจากข้อมูลห้องชั่วคราว"},{"type":"heading","text":"5. การเปิดเผยข้อมูล"},{"type":"paragraph","text":"ข้อมูลอาจถูกประมวลผลโดยผู้ให้บริการโครงสร้างพื้นฐานที่จำเป็นต่อการทำงานของแพลตฟอร์ม หรือเปิดเผยเมื่อมีหน้าที่ตามกฎหมาย"},{"type":"heading","text":"6. ความปลอดภัยและสิทธิของเจ้าของข้อมูล"},{"type":"paragraph","text":"เราจัดให้มีมาตรการทางเทคนิคเพื่อจำกัดการเข้าถึงข้อมูล ผู้ใช้สามารถติดต่อผู้ดูแลเพื่อสอบถามหรือร้องขอเกี่ยวกับข้อมูลส่วนบุคคลตามสิทธิที่กฎหมายกำหนด"},{"type":"heading","text":"7. ติดต่อเรา"},{"type":"paragraph","text":"ต้องเพิ่มช่องทางติดต่ออย่างเป็นทางการก่อนประกาศใช้นโยบายฉบับสมบูรณ์"}]'::jsonb,
'published','นโยบายความเป็นส่วนตัว | TARO22','ข้อมูลเกี่ยวกับการเก็บ ใช้ และดูแลข้อมูลส่วนบุคคลเมื่อใช้งานแพลตฟอร์ม TARO22','/privacy.html',now()),
('terms','เงื่อนไขการใช้บริการ','ข้อกำหนดเบื้องต้นสำหรับการใช้ TARO22 ในฐานะแม่หมอหรือผู้เข้าร่วมการอ่านไพ่',
'[{"type":"notice","text":"เอกสารนี้เป็นร่างเงื่อนไขการใช้งานเพื่อจัดโครงสร้างข้อมูลของเว็บไซต์ ควรได้รับการตรวจทานด้านกฎหมายก่อนประกาศใช้จริง"},{"type":"heading","text":"1. ขอบเขตบริการ"},{"type":"paragraph","text":"TARO22 เป็นแพลตฟอร์มเครื่องมือออนไลน์สำหรับสร้างโปรไฟล์แม่หมอ สร้างห้องอ่านไพ่ และเชื่อมต่อประสบการณ์การเปิดไพ่ระหว่างแม่หมอกับลูกค้า"},{"type":"heading","text":"2. บัญชีแม่หมอ"},{"type":"list","items":["ผู้สมัครต้องให้ข้อมูลที่ถูกต้องและดูแลข้อมูลเข้าสู่ระบบของตนเอง","ผู้ใช้ต้องไม่เปิดเผยรหัสผ่านหรืออนุญาตให้บุคคลอื่นใช้บัญชีโดยไม่ได้รับอนุญาต","ผู้ใช้รับผิดชอบต่อกิจกรรมที่เกิดขึ้นผ่านบัญชีของตน ภายใต้กฎหมายที่เกี่ยวข้อง"]},{"type":"heading","text":"3. การใช้ห้องอ่านไพ่"},{"type":"paragraph","text":"แม่หมอเป็นผู้สร้างห้องและส่งลิงก์พร้อมรหัสห้องให้ลูกค้า ผู้ใช้ต้องไม่ใช้ห้องเพื่อกระทำการที่ผิดกฎหมาย หลอกลวง คุกคาม หรือรบกวนการใช้งานของผู้อื่น"},{"type":"heading","text":"4. ค่าบริการและการชำระเงิน"},{"type":"paragraph","text":"แม่หมอเป็นผู้กำหนดค่าดูดวงและแจ้งช่องทางรับชำระเงินแก่ลูกค้า การชำระเงินค่าดูดวงเป็นการติดต่อระหว่างแม่หมอกับลูกค้าโดยตรง TARO22 ไม่หักส่วนแบ่งจากค่าดูดวงตามรูปแบบบริการปัจจุบัน"},{"type":"heading","text":"5. เนื้อหาและคำทำนาย"},{"type":"paragraph","text":"แม่หมอเป็นผู้รับผิดชอบต่อคำอธิบาย การตีความไพ่ และคำแนะนำที่ให้แก่ลูกค้า TARO22 ทำหน้าที่ให้บริการเครื่องมือทางเทคนิค"},{"type":"heading","text":"6. การใช้งานที่ไม่อนุญาต"},{"type":"list","items":["พยายามเข้าถึงบัญชี ห้อง หรือข้อมูลของผู้อื่นโดยไม่ได้รับอนุญาต","รบกวน ทำลาย หรือพยายามหลีกเลี่ยงมาตรการรักษาความปลอดภัยของระบบ","ใช้แพลตฟอร์มเพื่อหลอกลวง ละเมิดสิทธิ หรือกระทำการที่ผิดกฎหมาย"]},{"type":"heading","text":"7. การเปลี่ยนแปลงหรือระงับบริการ"},{"type":"paragraph","text":"TARO22 อาจปรับปรุง แก้ไข หรือระงับบางส่วนของบริการเพื่อบำรุงรักษา ความปลอดภัย หรือพัฒนาระบบ"},{"type":"heading","text":"8. ติดต่อผู้ดูแล"},{"type":"paragraph","text":"ช่องทางติดต่ออย่างเป็นทางการของ TARO22 จะต้องถูกเพิ่มในหน้านี้ก่อนประกาศใช้เงื่อนไขฉบับสมบูรณ์"}]'::jsonb,
'published','เงื่อนไขการใช้บริการ | TARO22','เงื่อนไขการใช้แพลตฟอร์ม TARO22 สำหรับแม่หมอและผู้เข้าร่วมการอ่านไพ่','/terms.html',now())
on conflict(slug) do nothing;

insert into public.public_faqs(question,answer_json,sort_order,is_published)
select v.question,v.answer_json::jsonb,v.sort_order,true
from (values
('TARO22 ส่งลิงก์ให้ลูกค้าแทนแม่หมอหรือไม่?','[{"type":"paragraph","text":"ไม่ แม่หมอเป็นผู้แชร์ลิงก์โปรไฟล์หรือลิงก์ห้องให้ลูกค้าผ่านช่องทางของตนเอง"}]',1),
('ใครเป็นผู้รับค่าดูดวง?','[{"type":"paragraph","text":"แม่หมอเป็นผู้แจ้งช่องทางรับเงินและรับชำระค่าดูดวงจากลูกค้าโดยตรง TARO22 ไม่หักส่วนแบ่งจากค่าดูดวงตามรูปแบบปัจจุบัน"}]',2),
('ลูกค้าดูประวัติการอ่านไพ่ย้อนหลังได้หรือไม่?','[{"type":"paragraph","text":"ปัจจุบันหน้าประวัติการอ่านไพ่เป็นเครื่องมือสำหรับแม่หมอที่เข้าสู่ระบบ ยังไม่มีระบบยืนยันตัวตนลูกค้าด้วย OTP เพื่อให้ลูกค้าเข้าดูประวัติด้วยตนเอง"}]',3)
) as v(question,answer_json,sort_order)
where not exists(select 1 from public.public_faqs);
