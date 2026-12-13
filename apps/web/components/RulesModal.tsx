'use client';

import { Dialog, DialogContent, DialogTrigger } from './ui/dialog';
import { formatNumber } from '@/lib/format';

export function RulesModal({ trigger }: { trigger: React.ReactNode }) {
  return (
    <Dialog>
      <DialogTrigger asChild>{trigger}</DialogTrigger>
      <DialogContent title="كيف تلعب سكرو؟" description="القواعد متأكدة من تطبيق سكرو الرسمي على جوجل بلاي وآب ستور.">
        <div className="space-y-4 text-sm leading-6 text-white/85">
          <section>
            <h3 className="font-bold text-gold-400">التوزيع</h3>
            <p>كل لاعب بياخد ٤ بطاقات مقلوبة، ومسموح له يشوف الاتنين اللي على أقصى اليمين في أول التوزيعة بس.</p>
          </section>
          <section>
            <h3 className="font-bold text-gold-400">دورك فيه ٣ اختيارات</h3>
            <ul className="list-disc space-y-1 pr-5">
              <li>تاخد البطاقة المركزية وتستبدلها بواحدة من عندك من غير ما تشوف اللي طلعت.</li>
              <li>تنسخ بطاقة: لو سحبت «بصرا»، ترمي أي بطاقة من إيدك على طول.</li>
              <li>تسحب من الكومة، تبص عليها، وتقرر: تبدلها بواحدة من عندك أو ترميها.</li>
            </ul>
          </section>
          <section>
            <h3 className="font-bold text-gold-400">البطاقات الخاصة</h3>
            <ul className="list-disc space-y-1 pr-5">
              <li>٧ و٨: بص على ورقة من عندك.</li>
              <li>٩ و١٠: بص على ورقة عند خصم.</li>
              <li>عين سيد: بص على ورقة من كل خصم أو ورقتين من عندك.</li>
              <li>مبادلة: بدّل ورقة من عندك بورقة من خصم، الاتنين مقفولين.</li>
              <li>بصرا: ارمي أي ورقة من إيدك على طول.</li>
              <li>خد وهات: ادّي ورقة من عندك لخصم وخد منه ورقة، الاتنين مقفولين.</li>
              <li>خود بس: ادّي ورقة من عندك لأي لاعب من غير ما تاخد منه حاجة.</li>
              <li>سكرو خضراء (صفر) وسكرو حمراء (٢٥): قيمتهم في الحساب زي ما مكتوب عليهم.</li>
            </ul>
            <p className="mt-2 text-white/60">
              البطاقات دي بتشتغل بس لو سحبتها من الكومة، مش لو جاتلك في التوزيع.
            </p>
          </section>
          <section>
            <h3 className="font-bold text-gold-400">سكرو</h3>
            <p>
              تقدر تقول «سكرو» من الدور الرابع في التوزيعة، مش في أول ٣ أدوار. بعدها مش بتلعب تاني، وكل لاعب تاني
              بياخد دور واحد بس، وبعدين الكل بيكشف.
            </p>
          </section>
          <section>
            <h3 className="font-bold text-gold-400">الحساب</h3>
            <ul className="list-disc space-y-1 pr-5">
              <li>الأقل نقاط في التوزيعة بياخد صفر، والباقي بياخدوا مجموع ورقهم.</li>
              <li>لو أكتر من واحد عندهم نفس الأقل، كلهم بياخدوا صفر.</li>
              <li>لو قلت سكرو وطلعت مش الأقل، نقاطك بتتضاعف.</li>
              <li>الجولة ٤ توزيعات، وبعدها الأقل في مجموع الجولة بياخد صفر والباقي بيتضاف لمجموع اللعبة.</li>
              <li>اللعبة بتخلص لما أي حد يوصل {formatNumber(100)} نقطة (أو اللي تختاره)، والفايز أقل مجموع.</li>
            </ul>
          </section>
          <section>
            <h3 className="font-bold text-gold-400">قيمة البطاقات</h3>
            <p>آس = ١، من ٢ لـ ١٠ بقيمتهم، ولد/بنت/شايب = ١٠، والبطاقات الخاصة = ١٥.</p>
          </section>
        </div>
      </DialogContent>
    </Dialog>
  );
}
