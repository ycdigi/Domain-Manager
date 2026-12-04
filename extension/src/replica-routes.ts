import {onRequestGet as read39} from '../../functions/api/extension-catalog/index'
import {onRequestGet as read38} from '../../functions/api/batches/[id]/members'
import {onRequestGet as read37} from '../../functions/api/batches/[id]'
import {onRequestGet as read36} from '../../functions/api/batches/index'
import {onRequestGet as read35} from '../../functions/api/website-management/index'
// Only these GET handlers can run against the local business replica. No caller-supplied SQL.
import {onRequestGet as read0} from '../../functions/api/websites/index'
import {onRequestGet as read1} from '../../functions/api/websites/[id]'
import {onRequestGet as read2} from '../../functions/api/websites/[id]/extension-context'
import {onRequestGet as read3} from '../../functions/api/websites/[id]/top-pages'
import {onRequestGet as read4} from '../../functions/api/websites/[id]/articles/index'
import {onRequestGet as read5} from '../../functions/api/websites/[id]/articles/[article_id]'
import {onRequestGet as read6} from '../../functions/api/articles/index'
import {onRequestGet as read7} from '../../functions/api/websites/[id]/tasks/index'
import {onRequestGet as read8} from '../../functions/api/websites/[id]/income/index'
import {onRequestGet as read9} from '../../functions/api/websites/[id]/effort/index'
import {onRequestGet as read10} from '../../functions/api/websites/[id]/operations/index'
import {onRequestGet as read11} from '../../functions/api/websites/[id]/ai-notes/index'
import {onRequestGet as read12} from '../../functions/api/websites/[id]/work-records/index'
import {onRequestGet as read13} from '../../functions/api/websites/[id]/site-search'
import {onRequestGet as read14} from '../../functions/api/websites/[id]/ahrefs-keywords/index'
import {onRequestGet as read15} from '../../functions/api/websites/[id]/ahrefs-keywords/[snapshot_id]'
import {onRequestGet as read16} from '../../functions/api/websites/[id]/keyword-reports/[report_id]'
import {onRequestGet as read17} from '../../functions/api/websites/[id]/gsc-queries'
import {onRequestGet as read19} from '../../functions/api/keywords'
import {onRequestGet as read20} from '../../functions/api/domain-seo/index'
import {onRequestGet as read21} from '../../functions/api/domains/index'
import {onRequestGet as read22} from '../../functions/api/prompts/index'
import {onRequestGet as read23} from '../../functions/api/prompts/[id]'
import {onRequestGet as read24} from '../../functions/api/prompt-categories/index'
import {onRequestGet as read25} from '../../functions/api/adsense/accounts/index'
import {onRequestGet as read26} from '../../functions/api/adsense/income/index'
import {onRequestGet as read27} from '../../functions/api/finance/index'
import {onRequestGet as read28} from '../../functions/api/gsc/accounts/index'
import {onRequestGet as read29} from '../../functions/api/resources/index'
import {onRequestGet as read30} from '../../functions/api/resources/links/index'
import {onRequestGet as read31} from '../../functions/api/resources/account-links/index'
import {onRequestGet as read32} from '../../functions/api/work-queue/index'
import {onRequestGet as read33} from '../../functions/api/workspace-summary/index'
import {onRequestGet as read34} from '../../functions/api/website-overview'
export const replicaRoutes=[
 {pattern:/^\/api\/extension-catalog$/,keys:[],read:read39},
 {pattern:/^\/api\/batches\/(\d+)\/members$/,keys:["id"],read:read38},
 {pattern:/^\/api\/batches\/(\d+)$/,keys:["id"],read:read37},
 {pattern:/^\/api\/batches$/,keys:[],read:read36},
 {pattern:/^\/api\/website-management$/,keys:[],read:read35},
 {pattern:/^\/api\/websites$/,keys:[],read:read0},
 {pattern:/^\/api\/websites\/(\d+)$/,keys:["id"],read:read1},
 {pattern:/^\/api\/websites\/(\d+)\/extension-context$/,keys:["id"],read:read2},
 {pattern:/^\/api\/websites\/(\d+)\/top-pages$/,keys:["id"],read:read3},
 {pattern:/^\/api\/websites\/(\d+)\/articles$/,keys:["id"],read:read4},
 {pattern:/^\/api\/websites\/(\d+)\/articles\/(\d+)$/,keys:["id", "article_id"],read:read5},
 {pattern:/^\/api\/articles$/,keys:[],read:read6},
 {pattern:/^\/api\/websites\/(\d+)\/tasks$/,keys:["id"],read:read7},
 {pattern:/^\/api\/websites\/(\d+)\/income$/,keys:["id"],read:read8},
 {pattern:/^\/api\/websites\/(\d+)\/effort$/,keys:["id"],read:read9},
 {pattern:/^\/api\/websites\/(\d+)\/operations$/,keys:["id"],read:read10},
 {pattern:/^\/api\/websites\/(\d+)\/ai-notes$/,keys:["id"],read:read11},
 {pattern:/^\/api\/websites\/(\d+)\/work-records$/,keys:["id"],read:read12},
 {pattern:/^\/api\/websites\/(\d+)\/site-search$/,keys:["id"],read:read13},
 {pattern:/^\/api\/websites\/(\d+)\/ahrefs-keywords$/,keys:["id"],read:read14},
 {pattern:/^\/api\/websites\/(\d+)\/ahrefs-keywords\/(\d+)$/,keys:["id", "snapshot_id"],read:read15},
 {pattern:/^\/api\/websites\/(\d+)\/keyword-reports\/(\d+)$/,keys:["id", "report_id"],read:read16},
 {pattern:/^\/api\/websites\/(\d+)\/gsc-queries$/,keys:["id"],read:read17},
 {pattern:/^\/api\/keywords$/,keys:[],read:read19},
 {pattern:/^\/api\/domain-seo$/,keys:[],read:read20},
 {pattern:/^\/api\/domains$/,keys:[],read:read21},
 {pattern:/^\/api\/prompts$/,keys:[],read:read22},
 {pattern:/^\/api\/prompts\/(\d+)$/,keys:["id"],read:read23},
 {pattern:/^\/api\/prompt-categories$/,keys:[],read:read24},
 {pattern:/^\/api\/adsense\/accounts$/,keys:[],read:read25},
 {pattern:/^\/api\/adsense\/income$/,keys:[],read:read26},
 {pattern:/^\/api\/finance$/,keys:[],read:read27},
 {pattern:/^\/api\/gsc\/accounts$/,keys:[],read:read28},
 {pattern:/^\/api\/resources$/,keys:[],read:read29},
 {pattern:/^\/api\/resources\/links$/,keys:[],read:read30},
 {pattern:/^\/api\/resources\/account-links$/,keys:[],read:read31},
 {pattern:/^\/api\/work-queue$/,keys:[],read:read32},
 {pattern:/^\/api\/workspace-summary$/,keys:[],read:read33},
 {pattern:/^\/api\/website-overview$/,keys:[],read:read34}
]
