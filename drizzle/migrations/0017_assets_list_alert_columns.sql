CREATE OR REPLACE VIEW public.assets_list WITH (security_invoker = true) AS
 SELECT a.id,
    a.asset_type,
    a.brand,
    a.model,
    a.serial_number,
    a.patrimony,
    a.imei,
    a.supplier,
    a.contract_number,
    a.lease_start,
    a.lease_end,
    a.monthly_cost,
    a.condition,
    a.location,
    a.status,
    a.intune_device_id,
    a.intune_last_sync,
    a.notes,
    a.created_at,
    a.updated_at,
    a.is_test,
    a.last_seen_location,
    a.bitdefender_installed,
    a.archived_at,
    COALESCE(x.assignments, '[]'::jsonb) AS assignments,
    x.holder_name,
    COALESCE(t.tag_ids, ARRAY[]::uuid[]) AS tag_ids,
    lower(translate(concat_ws(' '::text, a.serial_number, a.brand, a.model, a.patrimony, a.imei, a.location, a.last_seen_location, x.holder_name), 'áàâãäéèêëíìîïóòôõöúùûüçÁÀÂÃÄÉÈÊËÍÌÎÏÓÒÔÕÖÚÙÛÜÇ'::text, 'aaaaaeeeeiiiiooooouuuucAAAAAEEEEIIIIOOOOOUUUUC'::text)) AS search_text,
    x.holder_status,
    COALESCE(NULLIF(trim(a.last_seen_location), ''), NULLIF(trim(a.location), '')) AS effective_location
   FROM assets a
     LEFT JOIN LATERAL ( SELECT jsonb_agg(jsonb_build_object('id', s.id, 'status', s.status, 'employee', jsonb_build_object('id', e.id, 'full_name', e.full_name))) AS assignments,
            max(e.full_name) FILTER (WHERE s.status = 'ativo'::assignment_status) AS holder_name,
            max(e.status::text) FILTER (WHERE s.status = 'ativo'::assignment_status) AS holder_status
           FROM assignments s
             LEFT JOIN employees e ON e.id = s.employee_id
          WHERE s.asset_id = a.id) x ON true
     LEFT JOIN LATERAL ( SELECT array_agg(asset_tags.tag_id) AS tag_ids
           FROM asset_tags
          WHERE asset_tags.asset_id = a.id) t ON true;