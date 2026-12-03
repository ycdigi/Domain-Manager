import {Refresh,Star,StarFilled,ArrowLeft,ArrowRight,ArrowUp,ArrowDown,Upload,Plus,Minus,Delete,DocumentCopy,Search,QuestionFilled,SwitchButton,Close,Download,Position,DocumentAdd,ChatLineSquare,EditPen,DataAnalysis,View,Check,RefreshLeft,Reading,TopRight,Link,Connection,MoreFilled,Notebook,Setting} from '@element-plus/icons-vue'
import MarkdownIcon from './MarkdownIcon.vue'
import HtmlIcon from './HtmlIcon.vue'
import PdfIcon from './PdfIcon.vue'
import WordIcon from './WordIcon.vue'
export const icons={refresh:Refresh,star:Star,'star-filled':StarFilled,left:ArrowLeft,right:ArrowRight,up:ArrowUp,down:ArrowDown,upload:Upload,plus:Plus,minus:Minus,delete:Delete,copy:DocumentCopy,search:Search,help:QuestionFilled,settings:Setting,logout:SwitchButton,close:Close,download:Download,current:Position,'add-task':DocumentAdd,idea:ChatLineSquare,work:EditPen,chart:DataAnalysis,preview:View,save:Check,reset:RefreshLeft,read:Reading,external:TopRight,link:Link,connect:Connection,more:MoreFilled,markdown:MarkdownIcon,html:HtmlIcon,pdf:PdfIcon,word:WordIcon,note:Notebook,prompt:ChatLineSquare}
export type IconName=keyof typeof icons
