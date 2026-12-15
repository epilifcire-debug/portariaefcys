-- Administrador Master. Antes: Supabase > Authentication > Users > Add user
-- (epilif.cire@gmail.com, com "Auto Confirm User" marcado e uma senha forte).
-- Só funciona uma vez (enquanto não houver admin_master).
SELECT public.bootstrap_master(u.id, u.email) FROM auth.users u WHERE lower(u.email) = 'epilif.cire@gmail.com';
UPDATE public.profiles SET name = 'Eric Filipe', username = 'eric' WHERE lower(email) = 'epilif.cire@gmail.com';
