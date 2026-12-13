import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { getSQL } from '@/lib/db';
import { requireAdmin } from '@/lib/auth/server';
import { route,json,assertSameOrigin,parseBody,HttpError } from '@/lib/api';
import { contentKindSchema } from '@/lib/validation';
import { normalizeItem,validateAssets,adminItem } from '@/lib/content';
import { rateLimit } from '@/lib/rate-limit';
import { invalidateBootstrapCache } from '@/lib/bootstrap-cache';
type Context={params:Promise<{kind:string}>};
export const dynamic='force-dynamic';
export const GET=route(async(_request,ctx:Context)=>{
 await requireAdmin();const kind=contentKindSchema.parse((await ctx.params).kind),sql=getSQL();
 const rows=kind==='books'
  ? await sql`
      SELECT
        c.id,
        jsonb_strip_nulls(jsonb_build_object(
          'title', c.data->'title',
          'author', c.data->'author',
          'category', c.data->'category',
          'format', c.data->'format',
          'price', c.data->'price',
          'saleEnabled', c.data->'saleEnabled',
          'description', c.data->'description',
          'cover', c.data->'cover',
          'coverAssetId', c.data->'coverAssetId',
          'pdfAssetId', c.data->'pdfAssetId',
          'chaptersR2Key', c.data->'chaptersR2Key',
          'access', c.data->'access',
          'language', c.data->'language',
          'sourceUrl', c.data->'sourceUrl',
          'licenseLabel', c.data->'licenseLabel',
          'note', c.data->'note',
          'sortOrder', c.data->'sortOrder',
          'isbn', c.data->'isbn',
          'publisher', c.data->'publisher',
          'publishedYear', c.data->'publishedYear',
          'translator', c.data->'translator',
          'pageCount', c.data->'pageCount',
          'fileBytes', c.data->'fileBytes',
          'copyrightStatus', c.data->'copyrightStatus',
          'coverSource', c.data->'coverSource',
          'metadataVerified', c.data->'metadataVerified'
        )) AS data,
        c.status,
        c.created_at,
        c.updated_at,
        CASE
          WHEN (c.data->>'chapterCount') ~ '^[0-9]+$' THEN (c.data->>'chapterCount')::int
          WHEN c.data ? 'chapters' THEN jsonb_array_length(c.data->'chapters')
          ELSE 0
        END AS chapter_count,
        COALESCE(a.byte_size, CASE WHEN (c.data->>'fileBytes') ~ '^[0-9]+$' THEN (c.data->>'fileBytes')::bigint ELSE 0 END, 0) AS pdf_bytes
      FROM lowf_content c
      LEFT JOIN lowf_assets a
        ON (c.data->>'pdfAssetId') ~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$'
       AND a.id = (c.data->>'pdfAssetId')::uuid
      WHERE c.kind = 'books'
      ORDER BY c.updated_at DESC
      LIMIT 5000
    `
  : await sql`SELECT id,data,status,created_at,updated_at,0 AS chapter_count,0 AS pdf_bytes FROM lowf_content WHERE kind=${kind} ORDER BY updated_at DESC LIMIT 2500`;
 return json({items:rows.map(r=>({...r.data,id:r.id,status:r.status,chapterCount:Number(r.chapter_count||0),...(Number(r.pdf_bytes||0)>0?{pdfBytes:Number(r.pdf_bytes)}:{}),createdAt:r.created_at,updatedAt:r.updated_at}))});
});
export const POST=route(async(request,ctx:Context)=>{
 assertSameOrigin(request);const user=await requireAdmin();await rateLimit(`admin:${user.id}`,600,60);
 const kind=contentKindSchema.parse((await ctx.params).kind),body=await parseBody(request,z.record(z.string(),z.unknown()),4*1024*1024);
 if(!body.id)delete body.id;
 const item=normalizeItem(kind,body),id=String(item.id||randomUUID());item.id=id;
 await validateAssets(kind,item,user.id);const sql=getSQL();
 const rows=await sql`INSERT INTO lowf_content(kind,id,data,status) VALUES(${kind},${id},${JSON.stringify(item)}::jsonb,${String(item.status)}) ON CONFLICT(kind,id) DO NOTHING RETURNING id`;
 if(!rows.length)throw new HttpError(409,'Mã nội dung đã tồn tại.');
 invalidateBootstrapCache();
 return json({item:adminItem(item)},201);
});
