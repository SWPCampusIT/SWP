CREATE OR REPLACE VIEW user_role_view AS
SELECT
    u.id         AS user_id,
    u.email      AS user_email,
    r.id         AS role_id,
    r.name       AS role_name,
    ur.assigned_at
FROM public.users u
JOIN public.user_roles ur ON u.id = ur.user_id
JOIN public.roles r       ON ur.role_id = r.id;
