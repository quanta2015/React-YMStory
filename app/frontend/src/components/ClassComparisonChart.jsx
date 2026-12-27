import React, {useEffect, useRef} from "react";
import {
  Chart, BarController, BarElement, CategoryScale, LinearScale, Tooltip, Legend
} from "chart.js";

Chart.register(BarController, BarElement, CategoryScale, LinearScale, Tooltip, Legend);

const scoreLabels={
  id:"classScoreLabels",
  afterDatasetsDraw(chart){
    const {ctx}=chart;
    ctx.save();
    ctx.font="10px sans-serif";
    ctx.fillStyle="#254759";
    ctx.textBaseline="middle";
    chart.data.datasets.forEach((dataset,datasetIndex)=>{
      if(!chart.isDatasetVisible(datasetIndex))return;
      chart.getDatasetMeta(datasetIndex).data.forEach((bar,index)=>{
        if(dataset.data[index]==null)return;
        const label=Number(dataset.data[index]).toFixed(2);
        const x=Math.min(bar.x+4,chart.width-ctx.measureText(label).width-2);
        ctx.fillText(label,x,bar.y);
      });
    });
    ctx.restore();
  }
};

export default function ClassComparisonChart({rows,onSelectClass}){
  const canvasRef=useRef(null);
  useEffect(()=>{
    const canvas=canvasRef.current;
    const chart=new Chart(canvas,{
      type:"bar",
      data:{
        labels:rows.map(row=>[
          row.rank?"班均第"+row.rank+"名":"未排名",
          (row.school_name+" · "+row.class_name).slice(0,14)
        ]),
        datasets:[
          {label:"班级平均分",data:rows.map(row=>row.average_score),backgroundColor:"#047ebf",borderRadius:3,barThickness:12},
          {label:"班内个人最高分",data:rows.map(row=>row.highest_score),backgroundColor:"#c3943d",borderRadius:3,barThickness:12}
        ]
      },
      plugins:[scoreLabels],
      options:{
        indexAxis:"y",responsive:true,maintainAspectRatio:false,animation:false,
        layout:{padding:{right:36,top:4,bottom:4}},
        interaction:{mode:"index",intersect:false},
        plugins:{
          legend:{position:"top",align:"start",labels:{boxWidth:10,boxHeight:10,font:{size:10},padding:10}},
          tooltip:{
            callbacks:{
              title:items=>{
                const row=rows[items[0]?.dataIndex];
                return row?row.school_name+" · "+row.class_name+(row.rank?"（班均第"+row.rank+"名）":""):"";
              },
              label:item=>item.dataset.label+"："+Number(item.raw).toFixed(2),
              footer:()=>"点击查看全班个人排名"
            }
          }
        },
        scales:{
          x:{min:0,max:100,ticks:{stepSize:25,font:{size:10}},grid:{color:"#e7eef3"},title:{display:true,text:"分数（满分 100）",font:{size:10}}},
          y:{grid:{display:false},ticks:{autoSkip:false,font:{size:10},color:"#245575"}}
        }
      }
    });
    const select=event=>{
      const hits=chart.getElementsAtEventForMode(event,"nearest",{intersect:true},false);
      let index=hits[0]?.index;
      if(index==null){
        const rect=canvas.getBoundingClientRect();
        const x=(event.clientX-rect.left)*chart.width/rect.width;
        const y=(event.clientY-rect.top)*chart.height/rect.height;
        const axis=chart.scales.y;
        // Category labels are clickable as well as the bars.
        if(x>=axis.left && x<=axis.right && y>=axis.top && y<=axis.bottom){
          index=axis.getValueForPixel(y);
        }
      }
      const row=rows[index];
      if(row)onSelectClass(row.class_id);
    };
    canvas.addEventListener("click",select);
    return ()=>{
      canvas.removeEventListener("click",select);
      chart.destroy();
    };
  },[rows,onSelectClass]);
  return <div className="class-chart-canvas">
    <canvas ref={canvasRef} role="img" aria-label="班级均分与班内个人最高分对比图，满分100分">
      班级平均分和班内个人最高分对比。详细分数见右侧班级排名表，点击表中的班级可查看个人排名。
    </canvas>
  </div>;
}
