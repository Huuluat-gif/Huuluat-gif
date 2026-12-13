import { getUser,syncProfileIfNeeded,getProfileAvatar } from '@/lib/auth/server';
import { json,route } from '@/lib/api';
import { getMembership } from '@/lib/membership';
import { getUserData,statsFor } from '@/lib/user-data';
import { isDbLessPreview } from '@/lib/preview-proxy';
export const dynamic='force-dynamic';
export const GET=route(async()=>{
 if(isDbLessPreview()){const data={saved:[],progress:{},secondsByDay:{}};return json({user:null,data,membership:null,stats:statsFor(data.secondsByDay)});}
 const user=await getUser();if(!user){const data={saved:[],progress:{},secondsByDay:{}};return json({user:null,data,membership:null,stats:statsFor(data.secondsByDay)});}
 const [,data,membership,avatarUrl]=await Promise.all([syncProfileIfNeeded(user),getUserData(user.id),getMembership(user.id),getProfileAvatar(user.id)]);return json({user:{...user,avatarUrl},data,membership,stats:statsFor(data.secondsByDay)});
});
