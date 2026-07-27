-- 给 SkillName 枚举增加 SUBTITLE_BURN(Skill5:外部字幕烧制服务)。纯增量。
ALTER TYPE "SkillName" ADD VALUE IF NOT EXISTS 'SUBTITLE_BURN';
