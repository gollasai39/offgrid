-- Initial mode templates (read-only, owned by no user). Mirrors src/core/templates.ts.
insert into public.focus_modes (id, user_id, name, description, mode_type, icon, colour, is_template, template_key) values
  ('7e1f0001-0000-4000-8000-000000000001', null, 'Study Mode', 'Block social media, video and games while you study.', 'BLOCK', 'school', '#4F7DF3', true, 'study'),
  ('7e1f0001-0000-4000-8000-000000000002', null, 'Work Mode', 'Keep work tools open and distractions closed.', 'BLOCK', 'briefcase', '#0F9D8A', true, 'work'),
  ('7e1f0001-0000-4000-8000-000000000003', null, 'Sleep Mode', 'Only calls, alarms and essentials stay available.', 'ALLOW', 'moon', '#6C5CE7', true, 'sleep'),
  ('7e1f0001-0000-4000-8000-000000000004', null, 'Family Time', 'Stay reachable on WhatsApp and calls; everything else waits.', 'ALLOW', 'people', '#F2994A', true, 'family'),
  ('7e1f0001-0000-4000-8000-000000000005', null, 'Social Media Detox', 'A break from every social feed, in apps and in the browser.', 'BLOCK', 'leaf', '#27AE60', true, 'social_detox'),
  ('7e1f0001-0000-4000-8000-000000000006', null, 'Gym Mode', 'Music and fitness apps only.', 'ALLOW', 'barbell', '#EB5757', true, 'gym'),
  ('7e1f0001-0000-4000-8000-000000000007', null, 'Reading Mode', 'Just your books.', 'ALLOW', 'book', '#B7791F', true, 'reading'),
  ('7e1f0001-0000-4000-8000-000000000008', null, 'Custom Mode', 'Start from a blank mode.', 'BLOCK', 'options', '#64748B', true, 'custom');

insert into public.mode_targets (mode_id, target_type, package_name, application_name, category)
select m.id, 'APP', t.pkg, t.name, t.cat::public.app_category
from public.focus_modes m
join (values
  ('study', 'com.instagram.android', 'Instagram', 'SOCIAL_MEDIA'),
  ('study', 'com.facebook.katana', 'Facebook', 'SOCIAL_MEDIA'),
  ('study', 'com.twitter.android', 'X', 'SOCIAL_MEDIA'),
  ('study', 'com.snapchat.android', 'Snapchat', 'SOCIAL_MEDIA'),
  ('study', 'com.reddit.frontpage', 'Reddit', 'SOCIAL_MEDIA'),
  ('study', 'com.google.android.youtube', 'YouTube', 'VIDEO_ENTERTAINMENT'),
  ('study', 'com.netflix.mediaclient', 'Netflix', 'VIDEO_ENTERTAINMENT'),
  ('study', 'in.startv.hotstar', 'JioHotstar', 'VIDEO_ENTERTAINMENT'),
  ('work', 'com.instagram.android', 'Instagram', 'SOCIAL_MEDIA'),
  ('work', 'com.facebook.katana', 'Facebook', 'SOCIAL_MEDIA'),
  ('work', 'com.twitter.android', 'X', 'SOCIAL_MEDIA'),
  ('work', 'com.snapchat.android', 'Snapchat', 'SOCIAL_MEDIA'),
  ('work', 'com.reddit.frontpage', 'Reddit', 'SOCIAL_MEDIA'),
  ('work', 'com.google.android.youtube', 'YouTube', 'VIDEO_ENTERTAINMENT'),
  ('work', 'com.netflix.mediaclient', 'Netflix', 'VIDEO_ENTERTAINMENT'),
  ('family', 'com.whatsapp', 'WhatsApp', 'COMMUNICATION'),
  ('social_detox', 'com.instagram.android', 'Instagram', 'SOCIAL_MEDIA'),
  ('social_detox', 'com.facebook.katana', 'Facebook', 'SOCIAL_MEDIA'),
  ('social_detox', 'com.twitter.android', 'X', 'SOCIAL_MEDIA'),
  ('social_detox', 'com.snapchat.android', 'Snapchat', 'SOCIAL_MEDIA'),
  ('social_detox', 'com.reddit.frontpage', 'Reddit', 'SOCIAL_MEDIA'),
  ('gym', 'com.spotify.music', 'Spotify', 'VIDEO_ENTERTAINMENT'),
  ('reading', 'com.amazon.kindle', 'Kindle', 'EDUCATION')
) as t(tpl, pkg, name, cat) on m.template_key = t.tpl and m.is_template;

insert into public.mode_targets (mode_id, target_type, domain)
select m.id, 'WEBSITE', t.domain
from public.focus_modes m
join (values
  ('study', 'instagram.com'), ('study', 'facebook.com'), ('study', 'x.com'), ('study', 'reddit.com'),
  ('study', 'snapchat.com'), ('study', 'youtube.com'), ('study', 'netflix.com'),
  ('work', 'instagram.com'), ('work', 'facebook.com'), ('work', 'x.com'), ('work', 'reddit.com'),
  ('work', 'snapchat.com'), ('work', 'youtube.com'),
  ('social_detox', 'instagram.com'), ('social_detox', 'facebook.com'), ('social_detox', 'x.com'),
  ('social_detox', 'reddit.com'), ('social_detox', 'snapchat.com')
) as t(tpl, domain) on m.template_key = t.tpl and m.is_template;
